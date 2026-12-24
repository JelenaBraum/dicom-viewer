// Experimental Philips SBI 6.1 subset. Only channel 4 is interpreted.
// The surrounding Secondary Capture raster is a container, never a CT plane.
const count = 512 * 512;
const channels = [4,11,12,13,26,27];
const invalid = () => { throw new Error('Neplatný nebo nepodporovaný blok SBI.'); };

export function sbiChannel(bytes) {
  if (bytes.length < 156) invalid();
  const header = new DataView(bytes.buffer, bytes.byteOffset, 156);
  const word = i => header.getUint32(i*4, true);
  if (word(0)!==39 || word(1)!==61 || word(2)!==6 ||
      header.getFloat32(28,true)!==1 || header.getFloat32(32,true)!==-1024) invalid();
  let end = 156;
  for (let i=0; i<channels.length; i++) {
    const length = word(3+6*i);
    if (!length || word(4+6*i)!==channels[i] || length > bytes.length-end) invalid();
    end += length;
  }
  return bytes.subarray(156,156+word(3));
}

// Decode RLE directly into the delta parser. Runs can cross literal boundaries.
// At most three expanded bytes per sample, with a fixed output allocation.
export function decodeSbi(bytes) {
  const result = new Uint8Array(count*2);
  const out = new DataView(result.buffer);
  let sample = 0, pos = 0, state = 0, low = 0;
  for (let i=0; i<bytes.length; i++) {
    let v = bytes[i], repeat = 1;
    if (v===0xa5) {
      if (i+2>=bytes.length) invalid();
      repeat = bytes[++i]+1;
      v = bytes[++i];
    }
    while (repeat--) {
      if (pos>=count) invalid();
      if (state===1) { low = v; state = 2; continue; }
      if (state===2) { sample = low + 256*v; state = 0; }
      else if (v===0x5a) { state = 1; continue; }
      else sample += v<128 ? v : v-256;
      if (sample<0 || sample>4095) invalid();
      out.setInt16(pos++*2, sample-1024, true);
    }
  }
  if (pos!==count || state) invalid();
  return result;
}
