const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs-extra');
const { exec } = require('child_process');
const isDev = process.env.NODE_ENV === 'development';

let mainWindow;
let serialPort = null;
let parser = null;

// Load serialport with correct API
let SerialPort;
let ReadlineParser;
try {
  const { SerialPort: SP } = require('serialport');
  const { ReadlineParser: RP } = require('@serialport/parser-readline');
  SerialPort = SP;
  ReadlineParser = RP;
  console.log('SerialPort module loaded successfully');
} catch (error) {
  console.error('Failed to load SerialPort module:', error.message);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    icon: path.join(__dirname, 'assets', 'logo.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false,
      devTools: true
    },
    backgroundColor: '#f5f5f5',
    show: false
  });

  mainWindow.loadFile('index.html');
  
  // Show dev tools only in development mode
  if (isDev) {
    mainWindow.webContents.openDevTools();
    require('electron-reload')(__dirname, {
      electron: path.join(__dirname, 'node_modules', '.bin', 'electron'),
      hardResetMethod: 'exit'
    });
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (serialPort && serialPort.isOpen) {
      serialPort.close();
    }
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// IPC handler for page navigation
ipcMain.handle('load-page', async (event, pageName) => {
  try {
    const pagePath = path.join(__dirname, 'pages', `${pageName}.html`);
    const content = await fs.readFile(pagePath, 'utf8');
    return content;
  } catch (error) {
    console.error('Error loading page:', error);
    return `<div class="error-page">
              <h2>Page Not Found</h2>
              <p>The requested page could not be loaded.</p>
            </div>`;
  }
});

// IPC handler for listing serial ports
ipcMain.handle('list-serial-ports', async () => {
  try {
    console.log('=== SERIAL PORT DETECTION STARTED ===');
    console.log('Platform:', process.platform);
    
    // Try using serialport module if available
    if (SerialPort) {
      try {
        console.log('Attempting SerialPort.list()...');
        const ports = await SerialPort.list();
        console.log('SerialPort.list() returned:', ports);
        
        // Filter out Bluetooth devices
        const validPorts = ports.filter(port => {
          // Exclude Bluetooth
          if (port.path.includes('RFCOMM') || 
              port.manufacturer?.includes('Bluetooth') ||
              port.path?.includes('Bluetooth')) {
            return false;
          }
          return true;
        });
        
        console.log('Valid ports after filtering:', validPorts);
        
        if (validPorts && validPorts.length > 0) {
          console.log('SerialPort method succeeded, returning ports:', validPorts);
          return validPorts;
        }
      } catch (error) {
        console.error('SerialPort.list() error:', error.message);
      }
    } else {
      console.warn('SerialPort module not available');
    }
    
    // Fallback methods based on platform
    if (process.platform === 'win32') {
      console.log('Windows detected, using Windows-specific detection...');
      return await getWindowsPorts();
    } else if (process.platform === 'linux') {
      console.log('Linux detected, using Linux-specific detection...');
      return getLinuxPorts();
    } else if (process.platform === 'darwin') {
      console.log('macOS detected, using macOS-specific detection...');
      return getMacPorts();
    }
    
    console.warn('No platform-specific method found');
    return [];
  } catch (error) {
    console.error('=== ERROR IN SERIAL PORT DETECTION ===', error.message, error.stack);
    return [];
  }
});

// Windows fallback method
function getWindowsPorts() {
  return new Promise((resolve) => {
    console.log('Starting Windows port detection sequence...');
    
    // Try registry method first (most reliable for packaged apps)
    console.log('Step 1: Trying Windows Registry method...');
    getWindowsPortsFromRegistry((ports) => {
      if (ports && Array.isArray(ports) && ports.length > 0) {
        console.log('✓ Registry method succeeded, found ports:', ports);
        resolve(ports);
        return;
      }
      
      console.log('✗ Registry method returned no ports, trying method 2...');
      // Try PowerShell GET-WMI method
      console.log('Step 2: Trying PowerShell WMI method...');
      const powershellPath = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      exec(`"${powershellPath}" -NoProfile -Command "Get-WmiObject -Class Win32_SerialPort -ErrorAction SilentlyContinue | Select-Object Name, Description | Format-List"`, { timeout: 5000 }, (error, stdout) => {
        if (error) {
          console.error('✗ PowerShell WMI method failed:', error.message);
        } else if (stdout) {
          console.log('PowerShell output received, attempting to parse...');
          const lines = stdout.split('\n');
          const ports = [];
          lines.forEach(line => {
            const match = line.match(/Name\s*:\s*(COM\d+)/i);
            if (match) {
              console.log('✓ Found port via PowerShell:', match[1]);
              ports.push({
                path: match[1],
                manufacturer: 'Serial Device'
              });
            }
          });
          if (ports.length > 0) {
            console.log('✓ PowerShell method succeeded, found ports:', ports);
            resolve(ports);
            return;
          }
        }
        
        console.log('✗ PowerShell WMI method returned no ports, trying method 3...');
        // Try WMIC method
        console.log('Step 3: Trying WMIC method...');
        exec('wmic path win32_serialport get name,description 2>&1', { timeout: 5000 }, (error2, stdout2) => {
          if (!error2 && stdout2) {
            console.log('WMIC output received, attempting to parse...');
            parseWmicOutput(stdout2, (ports) => {
              if (ports && ports.length > 0) {
                console.log('✓ WMIC method succeeded, found ports:', ports);
                resolve(ports);
                return;
              }
              
              console.log('✗ WMIC method returned no ports, trying method 4...');
              // Try PowerShell device enum
              console.log('Step 4: Trying PowerShell device enumeration...');
              exec(`"${powershellPath}" -NoProfile -Command "Get-ChildItem -Path 'HKLM:\\\\HARDWARE\\\\DEVICEMAP\\\\SERIALCOMM' -ErrorAction SilentlyContinue | ForEach-Object { $_.GetValue($_) }"`, { timeout: 5000 }, (error3, stdout3) => {
                if (!error3 && stdout3) {
                  const comPorts = stdout3.split('\n').map(line => line.trim()).filter(line => line.startsWith('COM'));
                  if (comPorts.length > 0) {
                    const ports = comPorts.map(path => ({
                      path: path,
                      manufacturer: 'Serial Device'
                    }));
                    console.log('✓ PowerShell device enum succeeded, found ports:', ports);
                    resolve(ports);
                    return;
                  }
                }
                
                console.log('✗ Device enum failed, trying method 5 (FS scan)...');
                // Final fallback: scan for accessible COM ports
                console.log('Step 5: Scanning file system for COM ports...');
                getScanComPorts((ports) => {
                  if (ports && ports.length > 0) {
                    console.log('✓ FS scan succeeded, found ports:', ports);
                  } else {
                    console.log('✗ FS scan found no ports - no COM devices detected');
                  }
                  resolve(ports);
                });
              });
            });
          } else {
            console.error('✗ WMIC method failed:', error2?.message || 'No output');
            console.log('✗ WMIC error, trying method 4 (PowerShell device enum)...');
            // Try PowerShell device enum
            console.log('Step 4: Trying PowerShell device enumeration...');
            exec(`"${powershellPath}" -NoProfile -Command "Get-ChildItem -Path 'HKLM:\\\\HARDWARE\\\\DEVICEMAP\\\\SERIALCOMM' -ErrorAction SilentlyContinue | ForEach-Object { $_.GetValue($_) }"`, { timeout: 5000 }, (error3, stdout3) => {
              if (!error3 && stdout3) {
                const comPorts = stdout3.split('\n').map(line => line.trim()).filter(line => line.startsWith('COM'));
                if (comPorts.length > 0) {
                  const ports = comPorts.map(path => ({
                    path: path,
                    manufacturer: 'Serial Device'
                  }));
                  console.log('✓ PowerShell device enum succeeded, found ports:', ports);
                  resolve(ports);
                  return;
                }
              }
              
              console.log('✗ Device enum failed, trying method 5 (FS scan)...');
              // Final fallback: scan for accessible COM ports
              console.log('Step 5: Scanning file system for COM ports...');
              getScanComPorts((ports) => {
                if (ports && ports.length > 0) {
                  console.log('✓ FS scan succeeded, found ports:', ports);
                } else {
                  console.log('✗ FS scan found no ports - no COM devices detected');
                }
                resolve(ports);
              });
            });
          }
        });
      });
    });
  });
}

// Registry method for getting COM ports (most reliable in packaged app)
function getWindowsPortsFromRegistry(callback) {
  try {
    const Registry = require('winreg');
    const regKey = new Registry({
      hive: Registry.HKEY_LOCAL_MACHINE,
      key: '\\Hardware\\DeviceMap\\SerialComm\\'
    });
    
    regKey.values((err, items) => {
      if (err) {
        console.error('Registry read error:', err.message);
        callback([]);
        return;
      }
      
      if (!items || items.length === 0) {
        console.log('No items found in registry');
        callback([]);
        return;
      }
      
      const ports = items.map(item => {
        console.log('Registry item:', item.name, '=', item.value);
        return {
          path: item.value,
          manufacturer: 'Serial Device'
        };
      });
      
      console.log('Windows Registry ports found:', ports);
      callback(ports);
    });
  } catch (error) {
    console.error('Registry method error:', error.message);
    // Scan common COM ports as last resort
    getScanComPorts(callback);
  }
}

// Scan common COM ports if all else fails
function getScanComPorts(callback) {
  const fs = require('fs');
  const ports = [];
  
  console.log('Scanning for available COM ports...');
  // Check COM1 through COM50 (reasonable range for most systems)
  for (let i = 1; i <= 50; i++) {
    const comPort = `COM${i}`;
    try {
      // Try to open the port using fs
      const handle = fs.openSync(`\\\\.\\${comPort}`, 'r');
      fs.closeSync(handle);
      console.log(`Found COM port: ${comPort}`);
      ports.push({
        path: comPort,
        manufacturer: 'Serial Device'
      });
    } catch (e) {
      // Port doesn't exist or can't be accessed - that's fine, just skip
    }
  }
  
  console.log('Windows scanned ports result:', ports);
  callback(ports);
}

function parseWmicOutput(stdout, callback) {
  const lines = stdout.split('\n').filter(line => line.trim() !== '');
  const ports = [];
  
  // Skip the header line
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    
    // Extract COM port
    const match = line.match(/COM\d+/);
    if (match) {
      console.log(`WMIC found port: ${match[0]}`);
      ports.push({
        path: match[0],
        manufacturer: line.includes('USB') ? 'USB Serial' : 'Serial Device'
      });
    }
  }
  
  console.log('Windows WMIC ports result:', ports);
  callback(ports);
}

// Linux fallback method
function getLinuxPorts() {
  try {
    const fs = require('fs');
    const devDir = '/dev';
    const files = fs.readdirSync(devDir);
    const ports = [];
    
    // Look for tty devices
    const ttyPattern = /^tty(USB|ACM|S)/;
    
    files.forEach(file => {
      if (ttyPattern.test(file)) {
        ports.push({
          path: `${devDir}/${file}`,
          manufacturer: 'Unknown'
        });
      }
    });
    
    console.log('Linux fallback ports:', ports);
    return ports;
  } catch (error) {
    console.error('Error getting Linux ports:', error);
    return [];
  }
}

// macOS fallback method
function getMacPorts() {
  try {
    const fs = require('fs');
    const devDir = '/dev';
    const files = fs.readdirSync(devDir);
    const ports = [];
    
    // Look for tty devices
    const ttyPattern = /^tty\./;
    
    files.forEach(file => {
      if (ttyPattern.test(file)) {
        ports.push({
          path: `${devDir}/${file}`,
          manufacturer: 'Unknown'
        });
      }
    });
    
    console.log('macOS fallback ports:', ports);
    return ports;
  } catch (error) {
    console.error('Error getting macOS ports:', error);
    return [];
  }
}

// IPC handler for connecting to a serial port
ipcMain.handle('connect-serial-port', async (event, port, baudRate) => {
  try {
    console.log(`Connecting to ${port} at ${baudRate} baud...`);
    
    if (!SerialPort) {
      return { success: false, error: 'SerialPort module not available' };
    }
    
    if (serialPort && serialPort.isOpen) {
      await serialPort.close();
    }
    
    serialPort = new SerialPort({
      path: port,
      baudRate: parseInt(baudRate)
    });
    
    parser = serialPort.pipe(new ReadlineParser({ delimiter: '\n' }));
    
    console.log('Successfully connected to serial port');
    return { success: true };
  } catch (error) {
    console.error('Error connecting to serial port:', error.message);
    return { success: false, error: error.message };
  }
});

// IPC handler for disconnecting from a serial port
ipcMain.handle('disconnect-serial-port', async () => {
  try {
    if (serialPort && serialPort.isOpen) {
      await serialPort.close();
      serialPort = null;
      parser = null;
      console.log('Disconnected from serial port');
    }
    return { success: true };
  } catch (error) {
    console.error('Error disconnecting from serial port:', error);
    return { success: false, error: error.message };
  }
});

// IPC handler for sending a command to the serial port
ipcMain.handle('send-serial-command', async (event, command) => {
  try {
    if (!serialPort || !serialPort.isOpen) {
      return { success: false, error: 'Serial port not connected' };
    }
    
    console.log(`Sending command: ${command}`);
    serialPort.write(command + '\n');
    return { success: true };
  } catch (error) {
    console.error('Error sending command:', error);
    return { success: false, error: error.message };
  }
});

// Set up data listener
ipcMain.on('start-data-listener', (event) => {
  if (!parser) {
    event.reply('serial-data', { error: 'Serial port not connected' });
    return;
  }
  
  console.log('Starting data listener...');
  
  // Remove any existing listeners to prevent duplicates
  parser.removeAllListeners('data');
  
  parser.on('data', (data) => {
    const dataString = data.toString().trim();
    
    // Only process non-empty lines
    if (dataString) {
      console.log('Raw serial line received:', dataString);
      
      // Send every line to the frontend for filtering
      event.reply('serial-data', { data: dataString });
    }
  });
  
  console.log('Data listener ready and waiting for data...');
});

ipcMain.on('stop-data-listener', () => {
  if (parser) {
    parser.removeAllListeners('data');
    console.log('Stopped data listener');
  }
});