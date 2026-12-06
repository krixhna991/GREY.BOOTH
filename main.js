const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 920,
    height: 680,
    minWidth: 700,
    minHeight: 520,
    icon: path.join(__dirname, 'icon.ico'),
    frame: false,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    resizable: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.loadFile('index.html');

  // Fix Windows 10 white corners when clicking outside the app
  const refreshCorners = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setBackgroundColor('#00000000');
    mainWindow.setOpacity(0.99);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setOpacity(1);
      }
    }, 15);
  };

  mainWindow.on('blur', refreshCorners);
  mainWindow.on('focus', refreshCorners);
}

ipcMain.on('win-close', () => mainWindow.close());
ipcMain.on('win-min', () => mainWindow.minimize());
ipcMain.on('win-max', () => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});