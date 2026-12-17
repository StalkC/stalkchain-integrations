// Plain CSS rendered in a <style> tag: v3 of the Blocks SDK ships no UI kit, so the extension keeps
// its own small stylesheet close to Airtable's look (system font, 13px, blue primary buttons).
export const CSS = `
.sc { font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1d1f25; background: #fff; padding: 16px; box-sizing: border-box; min-height: 100vh; }
.sc.dark { color: #e8e9ec; background: #1f2125; }
.sc * { box-sizing: border-box; }
.sc h1 { font-size: 16px; font-weight: 600; margin: 0; display: flex; align-items: center; gap: 8px; }
.sc h2 { font-size: 13px; font-weight: 600; margin: 16px 0 6px; text-transform: none; }
.sc .muted { color: #616670; }
.sc.dark .muted { color: #a3a8b3; }
.sc .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.sc .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; }
.sc label.field { display: flex; flex-direction: column; gap: 4px; font-weight: 500; }
.sc select, .sc input[type=text], .sc input[type=password], .sc input[type=number] { font: inherit; padding: 6px 8px; border: 1px solid #d0d3d9; border-radius: 6px; background: #f6f7f9; color: inherit; width: 100%; }
.sc.dark select, .sc.dark input { background: #2a2d33; border-color: #3a3e46; }
.sc .seg { display: inline-flex; border: 1px solid #d0d3d9; border-radius: 6px; overflow: hidden; }
.sc .seg button { border: 0; background: transparent; padding: 6px 12px; font: inherit; color: inherit; cursor: pointer; }
.sc .seg button[aria-pressed=true] { background: #2d7ff9; color: #fff; }
.sc .outputs { border: 1px solid #e3e5e9; border-radius: 8px; }
.sc.dark .outputs { border-color: #3a3e46; }
.sc .group { display: flex; justify-content: space-between; align-items: baseline; padding: 7px 10px 3px; border-top: 1px solid #e3e5e9; }
.sc.dark .group { border-color: #3a3e46; }
.sc .outputs > div:first-child .group { border-top: 0; }
.sc .group .cost { font-size: 11px; color: #616670; }
.sc .out { display: grid; grid-template-columns: 20px 1fr 1fr; align-items: center; gap: 8px; padding: 2px 10px; min-height: 30px; }
.sc .out select { padding: 3px 6px; }
.sc .choice { display: flex; gap: 8px; align-items: flex-start; }
.sc .choice input { margin-top: 3px; }
.sc .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.sc button.btn { font: inherit; font-weight: 500; border-radius: 6px; padding: 7px 14px; border: 1px solid #d0d3d9; background: #fff; color: #1d1f25; cursor: pointer; }
.sc button.btn.primary { background: #2d7ff9; border-color: #2d7ff9; color: #fff; }
.sc button.btn.danger { background: #fff; border-color: #ef3061; color: #ef3061; }
.sc button.btn:disabled { opacity: .5; cursor: not-allowed; }
.sc .note { background: #f1f6ff; border: 1px solid #cfe0fe; border-radius: 8px; padding: 10px 12px; margin-top: 12px; }
.sc.dark .note { background: #1d2a40; border-color: #2c4470; }
.sc .warn { background: #fff8e6; border-color: #ffe0a3; }
.sc.dark .warn { background: #3a3120; border-color: #6b5420; }
.sc .error { background: #fff0f3; border-color: #ffc2d0; color: #b0123b; }
.sc .estimate { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 12px; }
.sc .stat { border: 1px solid #e3e5e9; border-radius: 8px; padding: 8px 10px; }
.sc.dark .stat { border-color: #3a3e46; }
.sc .stat b { display: block; font-size: 18px; font-weight: 600; }
.sc .bar { height: 8px; border-radius: 4px; background: #eef0f3; overflow: hidden; margin: 8px 0; }
.sc .bar > div { height: 100%; background: #20c933; transition: width .2s; }
.sc table.breakdown { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
.sc table.breakdown td { padding: 3px 0; }
.sc table.breakdown td:last-child { text-align: right; }
.sc a { color: #2d7ff9; }
.sc .logo { width: 22px; height: 22px; border-radius: 5px; background: linear-gradient(135deg, #17176b, #2d5be3); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; }
`;
