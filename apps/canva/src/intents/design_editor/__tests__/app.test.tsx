import { useFeatureSupport } from "@canva/app-hooks";
import { upload } from "@canva/asset";
import { addElementAtPoint } from "@canva/design";
import { requestOpenExternalUrl } from "@canva/platform";
import { auth } from "@canva/user";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { App, DASHBOARD_URL } from "src/intents/design_editor/app";
import { renderInTestProvider } from "src/utils/test_render";

jest.mock("@canva/app-hooks");

const MINT = "So11111111111111111111111111111111111111112";

const tokenCard = {
  kind: "token",
  mint: MINT,
  name: "Wrapped SOL",
  symbol: "SOL",
  priceUsd: 187.42,
  change24hPct: 3.1,
  holders: 3_200_000,
  trackedHolders: 42,
  trackedValueUsd: 1_250_000,
  generatedAt: "2026-12-17T10:30:00.000Z",
  notes: [],
};

function mockOauth(token: string | null) {
  const oauth = {
    getAccessToken: jest
      .fn()
      .mockResolvedValue(token ? { token, scope: new Set() } : null),
    requestAuthorization: jest.fn().mockResolvedValue({ status: "completed" }),
    deauthorize: jest.fn().mockResolvedValue(undefined),
  };
  jest.mocked(auth.initOauth).mockReturnValue(oauth as never);
  return oauth;
}

function mockFetch(status: number, body: unknown) {
  const fn = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

describe("StalkChain token cards app", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(useFeatureSupport).mockReturnValue(() => true);
    jest
      .mocked(requestOpenExternalUrl)
      .mockResolvedValue({ status: "completed" });
  });

  it("asks a new user to connect, using Canva's OAuth tab", async () => {
    const oauth = mockOauth(null);
    renderInTestProvider(<App />);
    const connect = await screen.findByRole("button", {
      name: "Connect StalkChain",
    });
    oauth.getAccessToken.mockResolvedValue({ token: "at_1", scope: new Set() });
    fireEvent.click(connect);
    await waitFor(() => expect(oauth.requestAuthorization).toHaveBeenCalled());
    expect(
      await screen.findByRole("button", { name: "Get live stats" }),
    ).toBeTruthy();
  });

  it("opens the dashboard to get a key", async () => {
    mockOauth(null);
    renderInTestProvider(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Get a StalkChain API key" }),
    );
    expect(requestOpenExternalUrl).toHaveBeenCalledWith({ url: DASHBOARD_URL });
  });

  it("validates the mint before calling the backend", async () => {
    mockOauth("at_1");
    const fetchMock = mockFetch(200, {});
    renderInTestProvider(<App />);
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: "nope" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Get live stats" }));
    expect(
      await screen.findByText("Enter a Solana token mint address."),
    ).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads a token card, then adds it as an image and as editable text", async () => {
    mockOauth("at_1");
    const fetchMock = mockFetch(200, { card: tokenCard });
    const whenUploaded = jest.fn().mockResolvedValue(undefined);
    jest
      .mocked(upload)
      .mockResolvedValue({ ref: "img-ref", whenUploaded } as never);

    renderInTestProvider(<App />);
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: MINT },
    });
    fireEvent.click(screen.getByRole("button", { name: "Get live stats" }));

    const addImage = await screen.findByRole("button", {
      name: "Add as image",
    });
    expect(fetchMock).toHaveBeenCalledWith("https://backend.test/api/card", {
      method: "POST",
      headers: {
        Authorization: "Bearer at_1",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ kind: "token", query: MINT }),
    });

    fireEvent.click(addImage);
    await waitFor(() => expect(whenUploaded).toHaveBeenCalled());
    const uploaded = jest.mocked(upload).mock.calls[0]![0] as {
      mimeType: string;
      url: string;
      width: number;
      height: number;
    };
    expect(uploaded.mimeType).toBe("image/svg+xml");
    expect(uploaded.url.startsWith("data:image/svg+xml;base64,")).toBe(true);
    expect([uploaded.width, uploaded.height]).toEqual([1200, 630]);
    expect(addElementAtPoint).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "image",
        ref: "img-ref",
        altText: expect.objectContaining({ decorative: false }),
      }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Add as editable text" }),
    );
    await waitFor(() =>
      expect(addElementAtPoint).toHaveBeenCalledWith(
        expect.objectContaining({ type: "group" }),
      ),
    );
    const group = jest
      .mocked(addElementAtPoint)
      .mock.calls.map((c) => c[0])
      .find((e) => e.type === "group") as {
      children: { type: string; children?: string[] }[];
    };
    const texts = group.children
      .filter((c) => c.type === "text")
      .map((c) => c.children?.[0]);
    expect(texts).toEqual(
      expect.arrayContaining(["Wrapped SOL", "$187.42", "+3.1% 24h", "42"]),
    );
  });

  it("sends the user back to connect when the backend says the connection is gone", async () => {
    const oauth = mockOauth("at_1");
    mockFetch(401, {
      error: { code: "not_connected", message: "Connect again" },
    });
    renderInTestProvider(<App />);
    fireEvent.click(await screen.findByRole("radio", { name: "Trader" }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "@ansem" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Get live stats" }));
    expect(
      await screen.findByText(
        "Your StalkChain connection expired. Connect again to keep going.",
      ),
    ).toBeTruthy();
    expect(oauth.deauthorize).toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Connect StalkChain" }),
    ).toBeTruthy();
  });

  it("shows StalkChain errors such as running out of credits", async () => {
    mockOauth("at_1");
    mockFetch(402, {
      error: { code: "insufficient_credits", message: "Top up your credits" },
    });
    renderInTestProvider(<App />);
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: MINT },
    });
    fireEvent.click(screen.getByRole("button", { name: "Get live stats" }));
    expect(await screen.findByText("Top up your credits")).toBeTruthy();
  });

  it("disconnects", async () => {
    const oauth = mockOauth("at_1");
    renderInTestProvider(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Disconnect StalkChain" }),
    );
    await waitFor(() => expect(oauth.deauthorize).toHaveBeenCalled());
    expect(
      await screen.findByRole("button", { name: "Connect StalkChain" }),
    ).toBeTruthy();
  });
});
