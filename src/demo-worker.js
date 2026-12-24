import { toy } from './demo.js';

self.onmessage = ({ data }) => self.postMessage(toy(data));
