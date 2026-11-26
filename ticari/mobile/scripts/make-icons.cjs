// İkon ve açılış ekranı görsellerini assets/icon-source.svg'den üretir: node scripts/make-icons.cjs assets/icon-source.svg assets
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const svg = fs.readFileSync(process.argv[2], 'utf8');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  const shot = async (w, h, html, out) => { const p = await b.newPage({ viewport: { width: w, height: h } }); await p.setContent(html); await p.screenshot({ path: out, omitBackground: false }); await p.close(); };
  const inner = svg.replace(/<svg/, '<svg style="width:100%;height:100%"');
  await shot(1024, 1024, `<body style="margin:0;background:#0f766e">${inner}</body>`, process.argv[3] + '/icon.png');
  await shot(1024, 1024, `<body style="margin:0;background:#0f766e;display:flex;align-items:center;justify-content:center;height:100vh"><div style="width:62%;height:62%">${inner}</div></body>`, process.argv[3] + '/icon-foreground.png');
  await shot(1024, 1024, `<body style="margin:0;background:#0f766e"></body>`, process.argv[3] + '/icon-background.png');
  await shot(2732, 2732, `<body style="margin:0;background:#0f766e;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font:bold 120px system-ui;color:#fff"><div style="width:520px;height:520px">${inner}</div><div style="margin-top:60px">Fiş Takip</div></body>`, process.argv[3] + '/splash.png');
  await shot(2732, 2732, `<body style="margin:0;background:#0f766e;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font:bold 120px system-ui;color:#fff"><div style="width:520px;height:520px">${inner}</div><div style="margin-top:60px">Fiş Takip</div></body>`, process.argv[3] + '/splash-dark.png');
  await b.close();
})();
