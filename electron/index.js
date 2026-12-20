const { app, BrowserWindow, protocol, shell, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// Register privileged app:// scheme BEFORE app.ready so ES modules (<script type="module">),
// fetch(), localStorage, and IndexedDB work cleanly with webSecurity: true (fixes file:// null-origin CORS).
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

const WWW_ROOT = path.resolve(__dirname, 'www');
const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf'
};

function registerAppProtocol() {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      let reqPath = decodeURIComponent(url.pathname || '/index.html');
      if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
      const relPath = reqPath.replace(/^\/+/, '');
      let filePath = path.resolve(WWW_ROOT, relPath);

      // Strict path-traversal guard
      if (!filePath.startsWith(WWW_ROOT + path.sep) && filePath !== WWW_ROOT) {
        return new Response('Forbidden', { status: 403 });
      }
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        return new Response('Not Found', { status: 404 });
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_MAP[ext] || 'application/octet-stream';
      const resp = await net.fetch(pathToFileURL(filePath).toString());
      return new Response(resp.body, {
        status: resp.status,
        headers: { 'Content-Type': contentType }
      });
    } catch (err) {
      return new Response('Internal Server Error', { status: 500 });
    }
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false
    },
    title: "Holy Garden EMIS"
  });

  // Load via app://emis so ES modules work strictly with webSecurity: true
  win.loadURL('app://emis/index.html');

  // Guard external links/popups: allow internal app:// only, route http/https externally
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('app://emis/')) {
      return { action: 'allow' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://emis/')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url).catch(() => {});
      }
    }
  });

  // Allow F12 or Ctrl+Shift+I only in unpackaged dev builds
  if (!app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown') {
        if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
          win.webContents.toggleDevTools();
          event.preventDefault();
        }
      }
    });
  }
}

app.whenReady().then(() => {
  registerAppProtocol();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
