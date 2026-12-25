import { makeFile } from './fixtures.js';

// Pillow 13 / libjpeg, quality 95, optimized Huffman tables. Each pair is
// the same 8x8 synthetic ramp before and after independent JPEG decoding.
// L=8+16x+12y. RGB=(90,10,30)+10x+8y, with RGB, 4:2:2 and 4:2:0 encodings.
const samples = {
  "mono": [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABoQAAAHAAAAAAAAAAAAAAAAAAAICSU0QlL/2gAIAQEAAD8AJ02ySQGjNB//2Q==",
    "CBgoOEhYaXgUIzRDVGN0gyAwQVBhcIGQLDtMXGx8jJw4SFhoeIiZqERTZHOEk6S0UWBxgJGgscBca3yMnKy8zA=="
  ],
  "rgb": [
    "/9j/7gAOQWRvYmUAZAAAAAAA/9sAQwACAQEBAQECAQEBAgICAgIEAwICAgIFBAQDBAYFBgYGBQYGBgcJCAYHCQcGBggLCAkKCgoKCgYICwwLCgwJCgoK/8AAEQgACAAIA1IRAEcRAEIRAP/EABUAAQEAAAAAAAAAAAAAAAAAAAgH/8QAGRAAAQUAAAAAAAAAAAAAAAAACAAkNEJR/9oADANSAEcAQgAAPwCyCSNsVhlUIxJG2KwyqOYkjbFYZVf/2Q==",
    "WgoeZBQobx8zeCg8gjJGjDxQlkZaoFBkYhImaxsvdiY6gDBEijpOk0NXnk5iqFhsahoudCQ4fy9DiDhMkkJWnExgplZqsGB0ciI2eys/hjZKkEBUmkpeo1Nnrl5yuGh8eio+hDRIjz9TmEhcolJmrFxwt2d7wHCEgjJGjDxQlkZaoFBkqlpus2N3vm6CyHiMijpOlERYn09jqFhssmJ2vGyAx3eL0ICUkkJWnExgplZqsGB0ump+w3OHzn6S2Iic"
  ],
  "ybr": [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAIAAgDASEAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAZEAACAwEAAAAAAAAAAAAAAAAACCQ0QlH/xAAVAQEBAAAAAAAAAAAAAAAAAAAECP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIWpK21YHMgGph//2Q==",
    "WQofYxQpbh80dyg9gTJHizxRlUZbn1BlYRInahswdSY7fzBFiTpPkkNYnU5jp1htaRovcyQ5fi9EhzhNkUJXm0xhpVZrr2B1cSI3eitAhTZLj0BVmUpfolNorV5zt2h9eSo/gzRJjj9Ul0hdoVJnq1xxtmd8v3CFgTJHizxRlUZbn1BlqVpvsmN4vW6Dx3iNiTpPk0RZnk9kp1htsWJ3u2yBxneMz4CVkUJXm0xhpVZrr2B1uWp/wnOIzX6T14id"
  ],
  "ybr420": [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAZEAEAAgMAAAAAAAAAAAAAAAAACCQ0QlH/xAAVAQEBAAAAAAAAAAAAAAAAAAAECP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIXEmNuLQ5qAGph//9k=",
    "WQofYxQpbh80dyg9gTJHizxRlUZbn1BlYRInahswdSY7fzBFiTpPkkNYnU5jp1htaRovcyQ5fi9EhzhNkUJXm0xhpVZrr2B1cSI3eitAhTZLj0BVmUpfolNorV5zt2h9eSo/gzRJjj9Ul0hdoVJnq1xxtmd8v3CFgTJHizxRlUZbn1BlqVpvsmN4vW6Dx3iNiTpPk0RZnk9kp1htsWJ3u2yBxneMz4CVkUJXm0xhpVZrr2B1uWp/wnOIzX6T14id"
  ]
};
export const example = name => samples[name].map(s => Buffer.from(s,'base64'));

export async function jpegFile({ streams = [example('mono')[0]], table = true, split = 16,
  color = 'MONOCHROME2', badOffset = false, ...options } = {}) {
  const planar = color.startsWith('MONOCHROME') ? undefined : 0;
  const file = makeFile({ syntax: '1.2.840.10008.1.2.4.50', rows: 8, columns: 8,
    frames: streams.length, bitsStored: 8, bitsAllocated: 8, signed: 0, values: [],
    planar, color, ...options });
  const head = Buffer.from(await file.arrayBuffer());
  if (color === 'MONOCHROME1') head.write(color,head.indexOf('MONOCHROME2'));
  head.write('OB',head.length-8);
  head.writeUInt32LE(0xffffffff,head.length-4);
  function item(bytes) {
    const header = Buffer.from('feff00e000000000','hex');
    header.writeUInt32LE(bytes.length,4);
    return Buffer.concat([header,bytes]);
  }
  const offsets = Buffer.alloc(table ? streams.length*4 : 0);
  const fragments = [];
  let pos = 0;
  for (const [i,stream] of streams.entries()) {
    if (table) offsets.writeUInt32LE(pos+(badOffset ? 2 : 0), i*4);
    const data = stream.length%2 ? Buffer.concat([stream,Buffer.alloc(1)]) : stream;
    for (let j=0;j<data.length;j+=split) {
      const part = item(data.subarray(j,j+split));
      fragments.push(part);
      pos += part.length;
    }
  }
  return Buffer.concat([head,item(offsets),...fragments,Buffer.from('feffdde000000000','hex')]);
}
