let graphInitialized = false;

document.addEventListener('pageLoaded', (e) => {
  if (e.detail.pageName === 'graph' && !graphInitialized) {
    console.log('Graph page loaded event received');
    // Wait a bit longer to ensure Chart.js is loaded
    setTimeout(initGraphPage, 200);
  }
});

function initGraphPage() {
  console.log('Initializing graph page...');
  
  // Check if Chart library is loaded
  if (typeof Chart === 'undefined') {
    console.warn('Chart.js not ready yet, retrying...');
    setTimeout(initGraphPage, 200);
    return;
  }
  
  console.log('Chart.js is available, proceeding...');
  
  // DOM Elements
  const comPortSelect = document.getElementById('com-port');
  const baudRateSelect = document.getElementById('baud-rate');
  const refreshBtn = document.getElementById('refresh-btn');
  const connectBtn = document.getElementById('connect-btn');
  const disconnectBtn = document.getElementById('disconnect-btn');
  const resetBtn = document.getElementById('reset-btn');
  const startBtn = document.getElementById('start-btn');
  const stopBtn = document.getElementById('stop-btn');
  const downloadBtn = document.getElementById('download-btn');
  const statusIndicator = document.getElementById('status-indicator');
  const statusText = document.getElementById('status-text');
  const tareBtn = document.getElementById('tare-btn');
  const calibrateBtn = document.getElementById('calibrate-btn');
  const enableControl = document.getElementById('enable-control');
  const thrustSlider = document.getElementById('thrust-slider');
  const sliderValue = document.getElementById('slider-value');
  const dataRateSpan = document.getElementById('data-rate');
  const sliderStopBtn = document.getElementById('slider-stop-btn');
  const startLoggingBtn = document.getElementById('start-logging-btn');
  const stopLoggingBtn = document.getElementById('stop-logging-btn');
  const liveThrustDisplay = document.getElementById('live-thrust');
  const liveTempDisplay = document.getElementById('live-temp');
  const liveRpmDisplay = document.getElementById('live-rpm');
  
  // Check if elements exist
  if (!comPortSelect || !baudRateSelect || !refreshBtn) {
    console.error('Graph page elements not found');
    setTimeout(initGraphPage, 200);
    return;
  }
  
  console.log('All elements found, proceeding with initialization');
  graphInitialized = true;
  
  // Data storage
  let dataPoints = [];
  let isConnected = false;
  let isReceivingData = false;
  let isLogging = false;
  let charts = {};
  let lastDataTime = Date.now();
  let dataCount = 0;
  let dataRateInterval = null;
  let isFirstThrustValue = true;  // Track if this is the first thrust value
  
  // Graph configuration - now only 3 parameters
  const graphConfigs = {
    thrust: { label: 'Thrust (grams)', color: 'rgba(75, 192, 192, 1)' },
    temp: { label: 'Temperature (°C)', color: 'rgba(255, 159, 64, 1)' },
    rpm: { label: 'RPM', color: 'rgba(54, 162, 235, 1)' }
  };
  
  // Initialize graphs
  initializeGraphs();
  
  // Slider control
  thrustSlider.addEventListener('input', (e) => {
    sliderValue.textContent = e.target.value;
  });
  
  thrustSlider.addEventListener('change', async (e) => {
    if (!isConnected) return;
    
    const value = e.target.value;
    console.log(`Sending slider value: ${value}`);
    
    try {
      const result = await window.electronAPI.sendSerialCommand(`SLIDER:${value}`);
      if (result.success) {
        showNotification(`Slider value ${value}% sent`, 'success');
      } else {
        showNotification(`Failed to send slider value: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error sending slider value:', error);
      showNotification('Failed to send slider value', 'error');
    }
  });
  
  enableControl.addEventListener('change', (e) => {
    thrustSlider.disabled = !e.target.checked;
    sliderStopBtn.disabled = !e.target.checked;
    if (!e.target.checked) {
      thrustSlider.value = 0;
      sliderValue.textContent = '0';
      if (isConnected) {
        window.electronAPI.sendSerialCommand('SLIDER:0');
      }
    }
  });
  
  // Graph visibility toggles
  Object.keys(graphConfigs).forEach(key => {
    const checkbox = document.getElementById(`check-${key}`);
    if (checkbox) {
      checkbox.addEventListener('change', (e) => {
        const container = document.getElementById(`graph-container-${key}`);
        if (container) {
          if (e.target.checked) {
            container.style.display = 'block';
          } else {
            container.style.display = 'none';
          }
        }
      });
    }
  });
  
  loadComPorts();
  
  refreshBtn.addEventListener('click', () => {
    console.log('Refresh button clicked');
    loadComPorts();
  });
  
  connectBtn.addEventListener('click', connect);
  disconnectBtn.addEventListener('click', disconnect);
  resetBtn.addEventListener('click', resetConnection);
  startBtn.addEventListener('click', startDataReception);
  stopBtn.addEventListener('click', stopDataReception);
  tareBtn.addEventListener('click', sendTareCommand);
  calibrateBtn.addEventListener('click', sendCalibrateCommand);
  downloadBtn.addEventListener('click', downloadCSV);
  sliderStopBtn.addEventListener('click', emergencySliderStop);
  startLoggingBtn.addEventListener('click', startLogging);
  stopLoggingBtn.addEventListener('click', stopLogging);
  
  console.log('Event listeners attached');
  
  function initializeGraphs() {
    Object.keys(graphConfigs).forEach(key => {
      const canvas = document.getElementById(`canvas-${key}`);
      if (!canvas) return;
      
      const ctx = canvas.getContext('2d');
      const config = graphConfigs[key];
      
      charts[key] = new Chart(ctx, {
        type: 'line',
        data: {
          labels: [],
          datasets: [{
            label: config.label,
            data: [],
            borderColor: config.color,
            backgroundColor: config.color.replace('1)', '0.1)'),
            borderWidth: 2,
            tension: 0.1,
            fill: true,
            pointRadius: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: {
            x: {
              display: true,
              ticks: {
                maxTicksLimit: 10
              }
            },
            y: {
              beginAtZero: true
            }
          },
          plugins: {
            legend: {
              display: true
            }
          }
        }
      });
    });
  }
  
  async function loadComPorts() {
    console.log('Loading COM ports...');
    try {
      comPortSelect.innerHTML = '<option value="">Loading...</option>';
      
      if (!window.electronAPI) {
        throw new Error('electronAPI not available - IPC bridge not initialized');
      }
      
      if (!window.electronAPI.listSerialPorts) {
        throw new Error('listSerialPorts method not available in electronAPI');
      }
      
      console.log('Calling electronAPI.listSerialPorts()...');
      const ports = await window.electronAPI.listSerialPorts();
      console.log('Received ports from IPC:', ports, 'Type:', typeof ports, 'Length:', Array.isArray(ports) ? ports.length : 'N/A');
      
      comPortSelect.innerHTML = '<option value="">Select Port</option>';
      
      if (!ports || !Array.isArray(ports)) {
        console.warn('Ports is not an array:', ports);
        showNotification('Invalid response from serial port detection', 'warning');
        return;
      }
      
      if (ports.length === 0) {
        console.warn('No ports found');
        showNotification('No COM ports found. Make sure your device is connected.', 'warning');
        return;
      }
      
      console.log(`Found ${ports.length} port(s), adding to dropdown...`);
      ports.forEach((port, index) => {
        console.log(`Port ${index}:`, port);
        const option = document.createElement('option');
        option.value = port.path;
        option.textContent = `${port.path}${port.manufacturer ? ' - ' + port.manufacturer : ''}`;
        comPortSelect.appendChild(option);
        console.log(`Added option for: ${port.path}`);
      });
      
      showNotification(`Found ${ports.length} COM port(s)`, 'success');
      console.log('COM ports loaded successfully');
    } catch (error) {
      console.error('Error loading COM ports:', error);
      console.error('Stack:', error.stack);
      comPortSelect.innerHTML = '<option value="">Error loading ports</option>';
      showNotification(`Failed to load COM ports: ${error.message}`, 'error');
    }
  }
  
  async function connect() {
    const port = comPortSelect.value;
    const baudRate = baudRateSelect.value;
    
    if (!port) {
      showNotification('Please select a COM port', 'error');
      return;
    }
    
    try {
      console.log(`Connecting to ${port} at ${baudRate} baud...`);
      
      const result = await window.electronAPI.connectSerialPort(port, baudRate);
      
      if (result.success) {
        isConnected = true;
        updateConnectionStatus(true);
        connectBtn.style.display = 'none';
        disconnectBtn.style.display = 'inline-block';
        startBtn.disabled = false;
        tareBtn.disabled = false;
        calibrateBtn.disabled = false;
        startLoggingBtn.disabled = true; // Disabled until data starts
        
        showNotification(`Connected to ${port}`, 'success');
        console.log('Connection successful');
      } else {
        showNotification(`Connection failed: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error connecting:', error);
      showNotification('Connection failed', 'error');
    }
  }
  
  async function disconnect() {
    try {
      console.log('Disconnecting...');
      
      if (isReceivingData) {
        stopDataReception();
      }
      
      const result = await window.electronAPI.disconnectSerialPort();
      
      if (result.success) {
        isConnected = false;
        updateConnectionStatus(false);
        connectBtn.style.display = 'inline-block';
        disconnectBtn.style.display = 'none';
        startBtn.disabled = true;
        stopBtn.disabled = true;
        tareBtn.disabled = true;
        calibrateBtn.disabled = true;
        startLoggingBtn.disabled = true;
        stopLoggingBtn.disabled = true;
        enableControl.checked = false;
        thrustSlider.disabled = true;
        thrustSlider.value = 0;
        sliderValue.textContent = '0';
        sliderStopBtn.disabled = true;
        
        showNotification('Disconnected', 'info');
      } else {
        showNotification(`Disconnection failed: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error disconnecting:', error);
      showNotification('Disconnection failed', 'error');
    }
  }
  
  function resetConnection() {
    console.log('Resetting connection...');
    if (isConnected) {
      disconnect();
    }
    
    dataPoints = [];
    dataCount = 0;
    isLogging = false;
    
    Object.values(charts).forEach(chart => {
      if (chart) {
        chart.data.labels = [];
        chart.data.datasets[0].data = [];
        chart.update();
      }
    });
    
    showNotification('Connection reset', 'info');
  }
  
  function updateConnectionStatus(connected) {
    if (connected) {
      statusIndicator.classList.remove('disconnected');
      statusIndicator.classList.add('connected');
      statusText.textContent = 'Connected';
    } else {
      statusIndicator.classList.remove('connected');
      statusIndicator.classList.add('disconnected');
      statusText.textContent = 'Disconnected';
    }
  }
  
  async function startDataReception() {
    if (!isConnected) {
      showNotification('Please connect first', 'error');
      return;
    }
    
    try {
      console.log('Starting data reception...');
      
      window.electronAPI.startDataListener(handleSerialData);
      
      await new Promise(resolve => setTimeout(resolve, 100));
      
      console.log('Sending S command to device...');
      const result = await window.electronAPI.sendSerialCommand('S');
      
      if (result.success) {
        isReceivingData = true;
        startBtn.disabled = true;
        stopBtn.disabled = false;
        tareBtn.disabled = false;
        calibrateBtn.disabled = true;
        startLoggingBtn.disabled = false; // Enable logging button
        
        // Start data rate calculation
        lastDataTime = Date.now();
        dataCount = 0;
        dataRateInterval = setInterval(updateDataRate, 1000);
        
        showNotification('Data reception started', 'success');
      } else {
        showNotification(`Failed to start: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error starting data reception:', error);
      showNotification('Failed to start data reception', 'error');
    }
  }
  
  function stopDataReception() {
    console.log('Stopping data reception...');
    isReceivingData = false;
    isLogging = false;
    isFirstThrustValue = true;  // Reset flag for next data session
    startBtn.disabled = false;
    stopBtn.disabled = true;
    tareBtn.disabled = false;
    calibrateBtn.disabled = false;
    startLoggingBtn.disabled = true;
    stopLoggingBtn.disabled = true;
    
    if (dataRateInterval) {
      clearInterval(dataRateInterval);
      dataRateInterval = null;
    }
    
    // Reset live display values to 0
    liveThrustDisplay.textContent = '0.00';
    liveTempDisplay.textContent = '0.0';
    liveRpmDisplay.textContent = '0';
    
    window.electronAPI.stopDataListener();
    
    if (isConnected) {
      window.electronAPI.sendSerialCommand('D');
    }
    
    showNotification('Data reception stopped', 'info');
  }
  
  function startLogging() {
    if (!isReceivingData) {
      showNotification('Start data reception first', 'error');
      return;
    }
    
    isLogging = true;
    startLoggingBtn.disabled = true;
    stopLoggingBtn.disabled = false;
    dataPoints = []; // Clear previous logged data
    
    showNotification('Data logging started', 'success');
    console.log('Data logging started');
  }
  
  function stopLogging() {
    isLogging = false;
    startLoggingBtn.disabled = false;
    stopLoggingBtn.disabled = true;
    
    showNotification('Data logging stopped', 'info');
    console.log('Data logging stopped');
  }
  
  function emergencySliderStop() {
    console.log('Emergency slider stop activated');
    
    // Set slider to 0
    thrustSlider.value = 0;
    sliderValue.textContent = '0';
    
    // Send command to hardware
    if (isConnected) {
      window.electronAPI.sendSerialCommand('SLIDER:0');
    }
    
    // Stop data reception if active
    if (isReceivingData) {
      window.electronAPI.sendSerialCommand('D');
      stopDataReception();
    }
    
    // Disconnect the serial port
    if (isConnected) {
      disconnect();
    }
    
    showNotification('Emergency stop! Disconnected from device.', 'warning');
  }
  
  function updateDataRate() {
    const now = Date.now();
    const elapsed = (now - lastDataTime) / 1000;
    const rate = dataCount / elapsed;
    dataRateSpan.textContent = rate.toFixed(1);
    
    lastDataTime = now;
    dataCount = 0;
  }
  
  async function sendTareCommand() {
    if (!isConnected) {
      showNotification('Please connect first', 'error');
      return;
    }
    
    // Auto-stop data reception if active
    if (isReceivingData) {
      stopDataReception();
      window.electronAPI.sendSerialCommand('D');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    try {
      console.log('Sending Tare command (T)...');
      tareBtn.disabled = true;
      
      const result = await window.electronAPI.sendSerialCommand('T');
      
      if (result.success) {
        showNotification('Tare command sent', 'info');
        setTimeout(() => {
          tareBtn.disabled = false;
          showNotification('Tare completed', 'success');
        }, 1000);
      } else {
        tareBtn.disabled = false;
        showNotification(`Failed to send Tare: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error sending Tare command:', error);
      tareBtn.disabled = false;
      showNotification('Failed to send Tare command', 'error');
    }
  }
  
  async function sendCalibrateCommand() {
    if (!isConnected) {
      showNotification('Please connect first', 'error');
      return;
    }
    
    if (isReceivingData) {
      showNotification('Stop data reception first', 'warning');
      return;
    }
    
    try {
      console.log('Sending Calibration command (C)...');
      calibrateBtn.disabled = true;
      tareBtn.disabled = true;
      startBtn.disabled = true;
      
      const result = await window.electronAPI.sendSerialCommand('C');
      
      if (result.success) {
        showNotification('ESC Calibration started! Motor will move. Stand back!', 'warning');
        
        setTimeout(async () => {
          try {
            window.electronAPI.startDataListener(handleSerialData);
            await new Promise(resolve => setTimeout(resolve, 100));
            
            const startResult = await window.electronAPI.sendSerialCommand('S');
            
            if (startResult.success) {
              isReceivingData = true;
              startBtn.disabled = true;
              stopBtn.disabled = false;
              calibrateBtn.disabled = false;
              tareBtn.disabled = true;
              startLoggingBtn.disabled = false;
              
              lastDataTime = Date.now();
              dataCount = 0;
              dataRateInterval = setInterval(updateDataRate, 1000);
              
              showNotification('Calibration completed! Data restarted.', 'success');
            } else {
              calibrateBtn.disabled = false;
              tareBtn.disabled = false;
              startBtn.disabled = false;
              showNotification('Calibration done. Click Start manually.', 'warning');
            }
          } catch (error) {
            calibrateBtn.disabled = false;
            tareBtn.disabled = false;
            startBtn.disabled = false;
            showNotification('Calibration done. Click Start manually.', 'info');
          }
        }, 4000);
        
      } else {
        calibrateBtn.disabled = false;
        tareBtn.disabled = false;
        startBtn.disabled = false;
        showNotification(`Failed to calibrate: ${result.error}`, 'error');
      }
    } catch (error) {
      console.error('Error sending Calibration command:', error);
      calibrateBtn.disabled = false;
      tareBtn.disabled = false;
      startBtn.disabled = false;
      showNotification('Failed to send Calibration command', 'error');
    }
  }
  
  function handleSerialData(data) {
    if (data.error) {
      console.error('Serial data error:', data.error);
      return;
    }
    
    const dataString = data.data.trim();
    
    if (!dataString) return;
    
    const statusMessages = ['CONNECTED_OK', 'TARE_OK', 'CALIBRATION_START', 'CALIBRATE_OK', 'S', 'D'];
    
    if (statusMessages.includes(dataString)) {
      console.log('Status message:', dataString);
      return;
    }
    
    if (isNaN(dataString.charAt(0))) {
      console.log('Non-data message:', dataString);
      return;
    }
    
    processData(dataString);
  }
  
  function processData(dataString) {
    // Expecting format: thrust,temp,rpm
    const values = dataString.split(',');
    
    if (values.length !== 3) {
      console.warn('Invalid data format (expected 3 values):', dataString);
      return;
    }
    
    const numValues = values.map(v => {
      const num = parseFloat(v.trim());
      return isNaN(num) ? null : num;
    });
    
    if (numValues.some(v => v === null)) {
      console.warn('Invalid data (non-numeric):', dataString);
      return;
    }
    
    // Multiply thrust by 1000, and additionally by 5 for the first value
    let thrustValue = numValues[0] * 1000;
    if (isFirstThrustValue) {
      thrustValue *= 5;
      isFirstThrustValue = false;
      console.log('First thrust value multiplied by 5:', thrustValue);
    }
    
    const dataPoint = {
      timestamp: new Date(),
      thrust: thrustValue,  // Convert to grams
      temp: numValues[1],
      rpm: numValues[2]
    };
    
    console.log('Valid data point:', dataPoint);
    console.log('Thrust value for display:', dataPoint.thrust);
    
    // Only log data if logging is enabled
    if (isLogging) {
      dataPoints.push(dataPoint);
    }
    
    dataCount++;
    
    // Update live value displays
    updateLiveValues(dataPoint);
    
    // Update charts (always update charts for real-time display)
    updateCharts(dataPoint);
  }
  
  function updateLiveValues(dataPoint) {
    liveThrustDisplay.textContent = dataPoint.thrust.toFixed(2);
    liveTempDisplay.textContent = dataPoint.temp.toFixed(1);
    liveRpmDisplay.textContent = Math.round(dataPoint.rpm);
  }
  
  function updateCharts(dataPoint) {
    const timeLabel = dataPoint.timestamp.toLocaleTimeString();
    
    Object.keys(graphConfigs).forEach(key => {
      if (charts[key]) {
        const value = dataPoint[key];
        const chart = charts[key];
        
        chart.data.labels.push(timeLabel);
        chart.data.datasets[0].data.push(value);
        
        // Keep only last 50 points
        if (chart.data.labels.length > 50) {
          chart.data.labels.shift();
          chart.data.datasets[0].data.shift();
        }
        
        chart.update('none');
      }
    });
  }
  
  function downloadCSV() {
    if (dataPoints.length === 0) {
      showNotification('No data to download', 'error');
      return;
    }
    
    let csvContent = "Date-Time,Thrust (g),Temperature (°C),RPM\n";
    
    dataPoints.forEach(point => {
      // Format date and time in one column as YYYY-MM-DD HH:MM:SS
      const date = point.timestamp;
      const dateStr = date.getFullYear() + '-' + 
                      String(date.getMonth() + 1).padStart(2, '0') + '-' + 
                      String(date.getDate()).padStart(2, '0');
      const timeStr = String(date.getHours()).padStart(2, '0') + ':' + 
                      String(date.getMinutes()).padStart(2, '0') + ':' + 
                      String(date.getSeconds()).padStart(2, '0');
      const timestamp = `${dateStr} ${timeStr}`;
      csvContent += `${timestamp},${point.thrust.toFixed(2)},${point.temp.toFixed(1)},${point.rpm.toFixed(0)}\n`;
    });
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `thrustmeter_data_${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showNotification(`CSV downloaded (${dataPoints.length} points)`, 'success');
  }
  
  function showNotification(message, type) {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      padding: 15px 20px;
      border-radius: 4px;
      color: white;
      font-weight: 500;
      z-index: 10000;
      opacity: 0;
      transition: opacity 0.3s;
      max-width: 400px;
    `;
    
    const colors = {
      success: '#4CAF50',
      error: '#f44336',
      warning: '#ff9800',
      info: '#2196F3'
    };
    notification.style.backgroundColor = colors[type] || colors.info;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
      notification.style.opacity = '1';
    }, 10);
    
    setTimeout(() => {
      notification.style.opacity = '0';
      setTimeout(() => {
        if (notification.parentNode) {
          document.body.removeChild(notification);
        }
      }, 300);
    }, 3000);
  }
}