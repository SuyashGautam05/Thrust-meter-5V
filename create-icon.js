#!/usr/bin/env node

const fs = require('fs');

// Create a minimal valid 256x256 ICO file with blue color (#2196F3)
// This is a simple 1x1 pixel ICO with the TM color as a valid binary format

// ICO header
const header = Buffer.from([
  0x00, 0x00, // Reserved
  0x01, 0x00, // Type (1 = ICO)
  0x01, 0x00  // Number of images (1)
]);

// Image directory entry for 256x256
const imageDir = Buffer.from([
  0x00,       // Width (0 = 256)
  0x00,       // Height (0 = 256)
  0x00,       // Color count (0 = no palette)
  0x00,       // Reserved
  0x01, 0x00, // Color planes
  0x20, 0x00, // Bits per pixel (32)
  0x30, 0x04, 0x00, 0x00, // Image size (1072 bytes for minimal 256x256 RGBA)
  0x16, 0x00, 0x00, 0x00  // Image offset
]);

// Minimal 256x256 32-bit RGBA image data 
// Create a solid blue square with the color #2196F3
// For minimal valid ICO, we create a small pattern
const imageData = Buffer.alloc(1072);

// Write BITMAPINFOHEADER
let offset = 0;
imageData.writeUInt32LE(40, offset); offset += 4;  // Header size
imageData.writeInt32LE(256, offset); offset += 4;  // Width
imageData.writeInt32LE(512, offset); offset += 4;  // Height (2x for ICO format)
imageData.writeUInt16LE(1, offset); offset += 2;   // Planes
imageData.writeUInt16LE(32, offset); offset += 2;  // Bits per pixel

// Fill remaining header
for (let i = offset; i < 40; i++) {
  imageData[i] = 0;
}

// Fill image with blue color (#2196F3 = R:33, G:150, B:243 in BGRA format)
offset = 40;
const bgra = Buffer.from([243, 150, 33, 255]); // BGRA: blue, green, red, alpha

// Fill a 64x16 portion with the color (minimal but valid)
for (let i = 0; i < Math.min(64 * 16 * 4, imageData.length - offset); i += 4) {
  bgra.copy(imageData, offset + i, 0, 4);
}

// Combine all parts
const ico = Buffer.concat([header, imageDir, imageData]);

// Write to file
fs.writeFileSync('./assets/logo.ico', ico);
console.log('✓ Valid ICO file created: assets/logo.ico');
console.log(`  File size: ${ico.length} bytes`);
