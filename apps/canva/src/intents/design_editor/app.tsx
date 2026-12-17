import { useFeatureSupport } from "@canva/app-hooks";
import {
  Alert,
  Button,
  FormField,
  ImageCard,
  LoadingIndicator,
  Rows,
  SegmentedControl,
  Text,
  TextInput,
  Title,
} from "@canva/app-ui-kit";
import { upload } from "@canva/asset";
import { addElementAtCursor, addElementAtPoint } from "@canva/design";
import { requestOpenExternalUrl } from "@canva/platform";
import { auth } from "@canva/user";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import * as styles from "styles/components.css";
import { CardApiError, fetchCard } from "src/api";
import {
  cardToElements,
  cardToSvg,
  layoutCard,
  svgDataUrl,
  type CardLabels,
} from "src/card/render";
import { validateCardRequest, type Card, type CardKind } from "src/card/types";

export const DASHBOARD_URL = "https://data.stalkchain.com/dashboard";

type AuthState = "checking" | "disconnected" | "connected";

function useCardLabels(): CardLabels {
  const intl = useIntl();
  return useMemo(
    () => ({
      solana: intl.formatMessage({
        defaultMessage: "Solana",
        description: "Blockchain name shown on a token card",
      }),
      price: intl.formatMessage({
        defaultMessage: "Price",
        description: "Card label: token price in US dollars",
      }),
      change24h: intl.formatMessage({
        defaultMessage: "24h",
        description:
          "Card label after the price change percentage: over the last 24 hours",
      }),
      holders: intl.formatMessage({
        defaultMessage: "Holders",
        description: "Card label: number of wallets holding the token",
      }),
      trackedHolders: intl.formatMessage({
        defaultMessage: "Tracked traders holding",
        description:
          "Card label: number of tracked traders (KOLs) holding the token",
      }),
      trackedValue: intl.formatMessage({
        defaultMessage: "Tracked traders' value",
        description: "Card label: US dollar value held by tracked traders",
      }),
      pnlAllTime: intl.formatMessage({
        defaultMessage: "Profit, all time",
        description:
          "Card label: a trader's all-time profit and loss in US dollars",
      }),
      winRate: intl.formatMessage({
        defaultMessage: "Win rate",
        description:
          "Card label: share of a trader's closed positions that were profitable",
      }),
      closedSample: (n: number) =>
        intl.formatMessage(
          {
            defaultMessage:
              "{count, plural, one {# closed trade} other {# closed trades}}",
            description:
              "Card note under the win rate: how many closed positions it is based on",
          },
          { count: n },
        ),
      trades: intl.formatMessage({
        defaultMessage: "Trades",
        description: "Card label: number of trades",
      }),
      followers: intl.formatMessage({
        defaultMessage: "Followers",
        description: "Card label: number of followers",
      }),
      portfolio: intl.formatMessage({
        defaultMessage: "Portfolio",
        description: "Card label: current portfolio value in US dollars",
      }),
      verified: intl.formatMessage({
        defaultMessage: "Verified",
        description: "Card badge: the trader's account is verified",
      }),
      source: intl.formatMessage({
        defaultMessage: "Live data from StalkChain",
        description: "Card footer naming the data source, followed by the date",
      }),
    }),
    [intl],
  );
}

export const App = () => {
  const intl = useIntl();
  const labels = useCardLabels();
  const isSupported = useFeatureSupport();
  const oauth = useMemo(() => auth.initOauth(), []);

  const [authState, setAuthState] = useState<AuthState>("checking");
  const [kind, setKind] = useState<CardKind>("token");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<"image" | "text" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);

  const refreshAuth = useCallback(async () => {
    const token = await oauth.getAccessToken();
    setAuthState(token ? "connected" : "disconnected");
    return token?.token ?? null;
  }, [oauth]);

  useEffect(() => {
    refreshAuth().catch(() => setAuthState("disconnected"));
  }, [refreshAuth]);

  const connect = async () => {
    setError(null);
    const res = await oauth.requestAuthorization();
    if (res.status === "completed") await refreshAuth();
  };

  const disconnect = async () => {
    await oauth.deauthorize();
    setCard(null);
    setAuthState("disconnected");
  };

  const layout = useMemo(
    () => (card ? layoutCard(card, labels, intl.locale) : null),
    [card, labels, intl.locale],
  );
  const imageUrl = useMemo(
    () => (layout ? svgDataUrl(cardToSvg(layout)) : null),
    [layout],
  );

  const getCard = async () => {
    setError(null);
    const parsed = validateCardRequest({ kind, query });
    if (!parsed.ok) {
      setError(
        kind === "token"
          ? intl.formatMessage({
              defaultMessage: "Enter a Solana token mint address.",
              description:
                "Error when the token input is not a valid Solana mint address",
            })
          : intl.formatMessage({
              defaultMessage: "Enter a trader handle, for example @ansem.",
              description:
                "Error when the trader handle input is invalid. Do not translate @ansem.",
            }),
      );
      return;
    }
    setLoading(true);
    try {
      const token = await refreshAuth();
      if (!token) return;
      setCard(await fetchCard(token, parsed.value));
    } catch (e) {
      if (e instanceof CardApiError && e.needsReconnect) {
        await oauth.deauthorize();
        setAuthState("disconnected");
        setError(
          intl.formatMessage({
            defaultMessage:
              "Your StalkChain connection expired. Connect again to keep going.",
            description:
              "Error shown when the saved StalkChain connection no longer works",
          }),
        );
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setLoading(false);
    }
  };

  const addElement = [addElementAtPoint, addElementAtCursor].find((fn) =>
    isSupported(fn),
  );
  const canAddGroup = isSupported(addElementAtPoint);

  const addImage = async () => {
    if (!layout || !imageUrl || !addElement) return;
    setAdding("image");
    try {
      const asset = await upload({
        type: "image",
        mimeType: "image/svg+xml",
        url: imageUrl,
        thumbnailUrl: imageUrl,
        width: layout.width,
        height: layout.height,
        aiDisclosure: "none",
      });
      await addElement({
        type: "image",
        ref: asset.ref,
        altText: { text: layout.altText, decorative: false },
      });
      await asset.whenUploaded();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAdding(null);
    }
  };

  const addText = async () => {
    if (!layout || !canAddGroup) return;
    setAdding("text");
    try {
      await addElementAtPoint({
        type: "group",
        children: cardToElements(layout),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAdding(null);
    }
  };

  if (authState === "checking") {
    return (
      <div className={styles.scrollContainer}>
        <LoadingIndicator size="medium" />
      </div>
    );
  }

  if (authState === "disconnected") {
    return (
      <div className={styles.scrollContainer}>
        <Rows spacing="2u">
          <Title size="small">
            <FormattedMessage
              defaultMessage="Live crypto stat cards"
              description="Heading on the connect screen"
            />
          </Title>
          <Text>
            <FormattedMessage
              defaultMessage="Add a card with a Solana token's price, 24h change and holders, or a trader's profit and win rate. Connect your StalkChain account to start."
              description="Explains what the app does before the user connects"
            />
          </Text>
          {error && <Alert tone="critical">{error}</Alert>}
          <Button variant="primary" onClick={connect} stretch>
            {intl.formatMessage({
              defaultMessage: "Connect StalkChain",
              description: "Button that opens the StalkChain connection tab",
            })}
          </Button>
          <Button
            variant="tertiary"
            onClick={() => requestOpenExternalUrl({ url: DASHBOARD_URL })}
            stretch
          >
            {intl.formatMessage({
              defaultMessage: "Get a StalkChain API key",
              description:
                "Button that opens the StalkChain dashboard in a new tab",
            })}
          </Button>
        </Rows>
      </div>
    );
  }

  return (
    <div className={styles.scrollContainer}>
      <Rows spacing="2u">
        <SegmentedControl<CardKind>
          value={kind}
          onChange={(v) => {
            setKind(v);
            setError(null);
          }}
          options={[
            {
              value: "token",
              label: intl.formatMessage({
                defaultMessage: "Token",
                description: "Tab: build a card for a token",
              }),
            },
            {
              value: "trader",
              label: intl.formatMessage({
                defaultMessage: "Trader",
                description: "Tab: build a card for a trader",
              }),
            },
          ]}
        />
        <FormField
          label={
            kind === "token"
              ? intl.formatMessage({
                  defaultMessage: "Solana token mint",
                  description: "Label of the token address input",
                })
              : intl.formatMessage({
                  defaultMessage: "Trader handle",
                  description: "Label of the trader handle input",
                })
          }
          value={query}
          control={(props) => (
            <TextInput
              {...props}
              onChange={setQuery}
              placeholder={
                kind === "token"
                  ? intl.formatMessage({
                      defaultMessage: "Token mint address",
                      description: "Placeholder of the token address input",
                    })
                  : intl.formatMessage({
                      defaultMessage: "@handle",
                      description:
                        "Placeholder of the trader handle input. Keep the @ sign.",
                    })
              }
            />
          )}
        />
        <Button variant="primary" onClick={getCard} loading={loading} stretch>
          {intl.formatMessage({
            defaultMessage: "Get live stats",
            description: "Button that loads the card data from StalkChain",
          })}
        </Button>
        {error && <Alert tone="critical">{error}</Alert>}
        {card && imageUrl && layout && (
          <Rows spacing="1u">
            <ImageCard
              thumbnailUrl={imageUrl}
              alt={layout.altText}
              ariaLabel={intl.formatMessage({
                defaultMessage: "Add card to design",
                description:
                  "Accessible label of the card preview; clicking it adds the card as an image",
              })}
              thumbnailAspectRatio={layout.width / layout.height}
              borderRadius="standard"
              onClick={addImage}
            />
            {card.notes.map((n) => (
              <Alert key={n} tone="warn">
                {n}
              </Alert>
            ))}
            <Button
              variant="primary"
              onClick={addImage}
              loading={adding === "image"}
              disabled={!addElement}
              stretch
            >
              {intl.formatMessage({
                defaultMessage: "Add as image",
                description:
                  "Button that adds the card to the design as one image",
              })}
            </Button>
            <Button
              variant="secondary"
              onClick={addText}
              loading={adding === "text"}
              disabled={!canAddGroup}
              tooltipLabel={
                canAddGroup
                  ? undefined
                  : intl.formatMessage({
                      defaultMessage:
                        "Editable cards aren't supported in this design",
                      description:
                        "Tooltip when grouped elements can't be added to the current design type",
                    })
              }
              stretch
            >
              {intl.formatMessage({
                defaultMessage: "Add as editable text",
                description:
                  "Button that adds the card as a group of editable text elements",
              })}
            </Button>
          </Rows>
        )}
        <Button variant="tertiary" onClick={disconnect} stretch>
          {intl.formatMessage({
            defaultMessage: "Disconnect StalkChain",
            description: "Button that removes the StalkChain connection",
          })}
        </Button>
      </Rows>
    </div>
  );
};
