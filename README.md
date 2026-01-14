# Thrust Meter Desktop Application

A desktop application built with Electron for monitoring and controlling a thrust measuring device via serial communication. The application provides real-time data visualization, logging capabilities, and device control features.

## Table of Contents
- [Connection Protocol](#connection-protocol)
- [Communication Commands](#communication-commands)
- [Features](#features)
- [Usage Guide](#usage-guide)

## Connection Protocol

### Serial Port Connection

The application establishes a connection to the thrust measurement device through a serial port using the following parameters:

```
- Baud Rate: 9600 (default, selectable)
- Data Bits: 8
- Stop Bits: 1
- Parity: None
- Flow Control: None
```

**Connection Flow:**
1. User selects a COM port from the dropdown menu
2. User selects a baud rate (default: 9600)
3. Click "Connect" button
4. Application sends connection request to the device
5. Device responds with `CONNECTED_OK` confirmation message
6. Connection status indicator turns green and displays "Connected"

---

## Communication Commands

### Device-to-Application Messages

| Message | Description |
|---------|-------------|
| `CONNECTED_OK` | Device confirms successful connection |
| `TARE_OK` | Tare operation completed successfully |
| `CALIBRATION_START` | Calibration process has started |
| `CALIBRATE_OK` | Calibration completed successfully |
| `S` | Acknowledge Start command |
| `D` | Acknowledge Stop command |
| `thrust,temp,rpm` | Data packet (e.g., `25.5,32.1,8500`) |

### Application-to-Device Commands

#### 1. **Start Data Reception**
```
Command: S
Description: Initiates continuous data streaming from the device
Response: Device begins sending data packets in format: thrust,temp,rpm
Effect: 
  - Starts real-time data display
  - Enables logging button
  - Begins data rate calculation
  - Updates charts in real-time
```

#### 2. **Stop Data Reception**
```
Command: D
Description: Stops data streaming from the device
Response: Device stops sending data
Effect:
  - Halts real-time data updates
  - Disables logging button
  - Stops data rate counter
```

#### 3. **Tare (Zero Adjustment)**
```
Command: T
Description: Zeros/tares the thrust measurement
Prerequisites:
  - Device must be connected
  - Data reception must be STOPPED
Response: TARE_OK
Effect:
  - Calibrates sensor to zero
  - 1-second delay before operation completes
```

#### 4. **Calibration**
```
Command: C
Description: Starts ESC (Electronic Speed Controller) calibration
Prerequisites:
  - Device must be connected
  - Data reception must be STOPPED
  - Motor will move during calibration
Response: CALIBRATION_START → CALIBRATE_OK
Duration: ~4 seconds
Effect:
  - Motor runs through calibration sequence
  - Automatically restarts data streaming after completion
  - Updates charts and displays in real-time
```

#### 5. **Thrust Control Slider**
```
Command: SLIDER:{value}
Example: SLIDER:75
Value Range: 0-100 (percentage)
Trigger: 
  - Fires continuously while slider is being moved
  - Also fires on slider release
Description: Controls motor thrust/speed percentage
Prerequisites:
  - Device must be connected
  - "Enable Control" checkbox must be checked
Effect:
  - Motor thrust adjusts to specified percentage
  - Live value displayed on slider
  - Current value shown in UI
```

#### 6. **Emergency Slider Stop**
```
Command: SLIDER:0 followed by D
Description: Emergency halt of motor and all operations
Effect:
  - Immediately sets thrust to 0%
  - Stops data reception
  - Resets all control buttons
  - Disables further slider control
  - Shows warning notification
Trigger: "Emergency Stop" button or slider stop button
```

---

## Features

### Real-Time Data Display
- **Live Thrust**: Current thrust measurement in grams
- **Live Temperature**: Current temperature in °C
- **Live RPM**: Current motor RPM
- Data Rate: Displays packets received per second

### Data Visualization
Three independent real-time charts:
1. **Thrust Graph**: Displays thrust measurements over time
2. **Temperature Graph**: Displays temperature over time
3. **RPM Graph**: Displays motor RPM over time

Each chart can be toggled on/off via checkboxes.

### Data Logging
- **Start Logging**: Begins recording data points when data reception is active
- **Stop Logging**: Stops recording data points
- **Download CSV**: Exports logged data to CSV file with timestamp, thrust, temperature, and RPM

### Device Control
- **Connect/Disconnect**: Establish or terminate serial connection
- **Refresh Ports**: Reload available COM ports
- **Reset Connection**: Clear data and reset connection state
- **Start/Stop Data**: Control continuous data streaming
- **Tare**: Zero the thrust measurement
- **Calibrate**: Run ESC calibration routine
- **Enable Control**: Toggle slider control enable/disable
- **Thrust Slider**: 0-100% motor thrust control

---

## Usage Guide

### Step 1: Connect to Device
1. Ensure your thrust measurement device is plugged in
2. Click "Refresh" to scan for available COM ports
3. Select the appropriate COM port from the dropdown
4. Select desired baud rate (9600 recommended)
5. Click "Connect" button
6. Wait for "Connected" status indicator (green)

### Step 2: Prepare Measurement
1. Click "Tare" button to zero the sensor
2. If needed, run "Calibrate" for ESC calibration
3. Allow 1-4 seconds for operation to complete

### Step 3: Start Data Reception
1. Click "Start" button
2. Real-time data will appear in charts and live value displays
3. Data rate counter shows packets per second

### Step 4: Control Motor Thrust
1. Check the "Enable Control" checkbox
2. Move the thrust slider to desired percentage (0-100%)
3. Slider updates on movement AND release
4. Motor adjusts thrust accordingly
5. For emergency stop, click "Emergency Stop" button

### Step 5: Log and Download Data
1. Click "Start Logging" to begin recording data
2. Let device run for desired duration
3. Click "Stop Logging" to end recording
4. Click "Download CSV" to export data
5. CSV file includes timestamp, thrust, temperature, and RPM

### Step 6: Disconnect
1. Click "Stop" button to stop data reception
2. Click "Disconnect" button to close serial connection
3. Connection status indicator turns red and displays "Disconnected"

---

## Data Format

### CSV Export Format
```
Timestamp,Thrust (g),Temperature (°C),RPM
2026-01-14 10:30:45,250.50,32.1,8500
2026-01-14 10:30:46,251.25,32.2,8510
```

### Serial Data Packet Format
```
thrust_value,temperature_value,rpm_value
25.5,32.1,8500
```
- **Thrust**: Received value × 1000 = grams
- **Temperature**: Direct value in °C
- **RPM**: Revolutions per minute

---

## Notes

- **Slider Behavior**: The thrust slider sends commands on both movement (input event) and release (change event) for responsive control
- **Chart Display**: Charts retain last 50 data points for performance
- **Data Rate**: Calculated every second, showing packets per second
- **Auto-Restart**: Calibration automatically restarts data streaming upon completion
- **Notifications**: All operations show status notifications in top-right corner

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| No COM ports found | Check device is connected, try "Refresh" button |
| Connection failed | Verify baud rate matches device, try different rate |
| No data appearing | Click "Start" button, ensure device is powered |
| Slider not responsive | Click "Enable Control" checkbox first |
| Download button disabled | Click "Start Logging" first, collect some data |

---

## System Requirements

- Windows/Linux/macOS with Electron runtime
- Serial device compatible with standard serial communication
- Modern web browser (Chromium-based)

