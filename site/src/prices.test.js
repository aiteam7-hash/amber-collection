import assert from 'node:assert/strict';
import { shopPrice, products } from './products.js';

// The user's own example, then every PDF rate.
assert.equal(shopPrice(1095), 1295);
assert.equal(shopPrice(1895), 2295);
assert.equal(shopPrice(1995), 2395);
assert.equal(shopPrice(1795), 2195);
assert.equal(shopPrice(1695), 1995);
assert.equal(shopPrice(1550), 1895);
for (const p of products) assert.equal(p.price % 100, 95, p.name);
assert.equal(new Set(products.map((p) => p.slug)).size, products.length);
for (const p of products) assert.ok(p.colour, p.name + ' has a colour');
console.log('prices ok:', products.map((p) => p.price).join(' '));
