import { crc32, deflateRawSync } from 'node:zlib';

export function element(group, tag, vr, value) {
  let bytes = typeof value === 'string' ? Buffer.from(value, 'ascii') : Buffer.from(value);
  if (bytes.length % 2) bytes = Buffer.concat([bytes, Buffer.from([vr === 'UI' ? 0 : 32])]);
  const long = ['OB', 'OW', 'SQ', 'UN', 'UT'].includes(vr);
  const header = Buffer.alloc(long ? 12 : 8);
  header.writeUInt16LE(group, 0);
  header.writeUInt16LE(tag, 2);
  header.write(vr, 4, 'ascii');
  if (long) header.writeUInt32LE(bytes.length, 8);
  else header.writeUInt16LE(bytes.length, 6);
  return Buffer.concat([header, bytes]);
}

export function us(value) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(value);
  return b;
}

export function makeFile({ study = '1.2.3', id = '1.2.3.4.5', imageType, modality, date, spatial, syntax = '1.2.840.10008.1.2.1', values = [0, 2047, 2048, 4095], frames = 1, rows = 2, columns = 2, signed = 1, bitsAllocated = 16, bitsStored = 12, planar, color = 'RGB' } = {}) {
  const pixels = bitsAllocated === 8 ? Buffer.from(values) : Buffer.alloc(values.length * 2);
  if (bitsAllocated === 16) values.forEach((value, i) => pixels.writeUInt16LE(value, i * 2));
  const preamble = Buffer.alloc(132);
  preamble.write('DICM', 128);
  const bytes = Buffer.concat([
    preamble,
    element(0x0002, 0x0010, 'UI', syntax),
    ...(date ? [element(8, 0x22, 'DA', date)] : []),
    ...(imageType ? [element(8, 8, 'CS', imageType)] : []),
    ...(imageType || modality ? [element(8, 0x60, 'CS', modality || 'CT')] : []),
    ...(spatial ? [
      element(0x0020,0x0032,'DS',spatial.position.join('\\')),
      element(0x0020,0x0037,'DS','1\\0\\0\\0\\1\\0'),
      element(0x0028,0x0030,'DS','1\\1'),
      element(0x0020,0x0052,'UI','1.2.3.9'),
    ] : []),
    element(0x0008, 0x0018, 'UI', id),
    element(0x0020, 0x000d, 'UI', study),
    element(0x0020, 0x000e, 'UI', '1.2.3.4'),
    element(0x0028, 0x0002, 'US', us(planar == null ? 1 : 3)),
    element(0x0028, 0x0004, 'CS', planar == null ? 'MONOCHROME2' : color),
    ...(planar == null ? [] : [element(0x0028, 0x0006, 'US', us(planar))]),
    element(0x0028, 0x0008, 'IS', String(frames)),
    element(0x0028, 0x0010, 'US', us(rows)),
    element(0x0028, 0x0011, 'US', us(columns)),
    element(0x0028, 0x0100, 'US', us(bitsAllocated)),
    element(0x0028, 0x0101, 'US', us(bitsStored)),
    element(0x0028, 0x0102, 'US', us(bitsStored - 1)),
    element(0x0028, 0x0103, 'US', us(signed)),
    element(0x7fe0, 0x0010, 'OW', pixels),
  ]);
  if (syntax === '1.2.840.10008.1.2.2') {
    // File meta stays little endian. Convert the synthetic dataset in place.
    let pos = 140 + bytes.readUInt16LE(138);
    while (pos < bytes.length) {
      const vr = bytes.toString('ascii', pos + 4, pos + 6);
      const long = vr === 'OW';
      const size = long ? bytes.readUInt32LE(pos + 8) : bytes.readUInt16LE(pos + 6);
      bytes.subarray(pos, pos + 4).swap16();
      if (long) bytes.subarray(pos + 8, pos + 12).swap32();
      else bytes.subarray(pos + 6, pos + 8).swap16();
      pos += long ? 12 : 8;
      if (long || vr === 'US') bytes.subarray(pos, pos + size).swap16();
      pos += size;
    }
  }
  return { name: 'synthetic.dcm', size: bytes.length, lastModified: 0, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
}

export function syntheticSbi(z = 0) {
  const header = Buffer.alloc(156);
  header.writeUInt32LE(39,0);
  header.writeUInt32LE(61,4);
  header.writeUInt32LE(6,8);
  header.writeFloatLE(1,28);
  header.writeFloatLE(-1024,32);
  const bytes = [];
  for (let y=0;y<512;y++) {
    // Each row has a raised central plateau, surrounded by air.
    const level = y>=96 && y<416 ? 1500+z*80 : 0;
    bytes.push(0xa5,127,0,0x5a,level&255,level>>8,0xa5,254,0,0x5a,0,0,0xa5,126,0);
  }
  [4,11,12,13,26,27].forEach((id,i) => {
    header.writeUInt32LE(i ? 1 : bytes.length,12+24*i);
    header.writeUInt32LE(id,16+24*i);
  });
  const preamble = Buffer.alloc(132);
  preamble.write('DICM',128);
  const payload = Buffer.alloc(8192);
  header.copy(payload);
  Buffer.from(bytes).copy(payload,156);
  return Buffer.concat([preamble,
    element(2,16,'UI','1.2.840.10008.1.2.1'),
    element(8,8,'CS','DERIVED\\SECONDARY\\SBI'),
    element(8,22,'UI','1.2.840.10008.5.1.4.1.1.7'),
    element(8,24,'UI','1.2.3.4.'+(z+1)), element(8,96,'CS','CT'), element(8,112,'LO','Philips'),
    element(32,13,'UI','1.2.3'), element(32,14,'UI','1.2.3.4'), element(32,19,'IS',String(z+1)),
    element(32,50,'DS','0\\0\\'+2*z), element(32,55,'DS','1\\0\\0\\0\\1\\0'), element(32,82,'UI','1.2.3'),
    element(40,2,'US',us(1)), element(40,4,'CS','MONOCHROME2'),
    element(40,16,'US',us(8)), element(40,17,'US',us(512)), element(40,48,'DS','0.5\\0.5'),
    element(40,256,'US',us(16)), element(40,257,'US',us(16)), element(40,258,'US',us(15)),
    element(40,259,'US',us(0)), element(0x7fe0,16,'OW',payload),
  ]);
}

export function zip(data, name = 'nested/image', method = 8) {
  const packed = method === 8 ? deflateRawSync(data) : data;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc32(data), 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50);
  local.copy(central, 6, 4, 30);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + packed.length, 16);
  return Buffer.concat([local, Buffer.from(name), packed, central, Buffer.from(name), end]);
}
