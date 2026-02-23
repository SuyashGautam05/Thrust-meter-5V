#!/usr/bin/env node

const { exec } = require('child_process');
const fs = require('fs');

console.log('=== COM PORT DETECTION TEST ===\n');
console.log('Platform:', process.platform);

// Test 1: SerialPort module
console.log('\n[Test 1] SerialPort module...');
try {
  const { SerialPort } = require('serialport');
  SerialPort.list().then(ports => {
    console.log('Result:', ports);
    if (ports.length > 0) {
      console.log('✓ SerialPort module works');
    } else {
      console.log('✗ No ports found via SerialPort');
    }
  }).catch(err => {
    console.log('✗ Error:', err.message);
  });
} catch (e) {
  console.log('✗ SerialPort module not loaded:', e.message);
}

// Test 2: Registry method (Windows)
if (process.platform === 'win32') {
  console.log('\n[Test 2] Windows Registry method...');
  try {
    const Registry = require('winreg');
    const regKey = new Registry({
      hive: Registry.HKEY_LOCAL_MACHINE,
      key: '\\Hardware\\DeviceMap\\SerialComm\\'
    });
    
    regKey.values((err, items) => {
      if (err) {
        console.log('✗ Registry error:', err.message);
      } else if (items && items.length > 0) {
        console.log('✓ Registry found ports:');
        items.forEach(item => {
          console.log('  -', item.value);
        });
      } else {
        console.log('✗ No ports in registry');
      }
    });
  } catch (e) {
    console.log('✗ Registry module error:', e.message);
  }

  // Test 3: PowerShell WMI
  console.log('\n[Test 3] PowerShell WMI method...');
  const psPath = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  exec(`"${psPath}" -NoProfile -Command "Get-WmiObject -Class Win32_SerialPort -ErrorAction SilentlyContinue | Select-Object Name"`, { timeout: 5000 }, (error, stdout) => {
    if (error) {
      console.log('✗ PowerShell error:', error.message);
    } else if (stdout) {
      const ports = stdout.split('\n').filter(line => line.match(/COM\d+/));
      if (ports.length > 0) {
        console.log('✓ PowerShell found ports:');
        ports.forEach(port => {
          console.log('  -', port.trim());
        });
      } else {
        console.log('✗ No ports in PowerShell output');
      }
    }
  });

  // Test 4: File system scan
  console.log('\n[Test 4] File system scan for COM ports...');
  const foundPorts = [];
  for (let i = 1; i <= 10; i++) {
    const comPort = `COM${i}`;
    try {
      const handle = fs.openSync(`\\\\.\\${comPort}`, 'r');
      fs.closeSync(handle);
      foundPorts.push(comPort);
      console.log('  ✓ Found:', comPort);
    } catch (e) {
      // Port not accessible
    }
  }
  if (foundPorts.length === 0) {
    console.log('✗ No COM ports found in file system scan (1-10)');
  }
}

console.log('\n=== TEST COMPLETE ===');
