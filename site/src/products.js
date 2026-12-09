// Source: collection/Kurti_Sets_Rate_Size.pdf. `rate` is the PDF rate; the shop price is derived.

// Rate + 20%, then the nearest price ending in 95 (1095 -> 1314 -> 1295).
export function shopPrice(rate) {
  const raised = rate * 1.2;
  const lower = Math.floor((raised - 95) / 100) * 100 + 95;
  const upper = lower + 100;
  return raised - lower <= upper - raised ? lower : upper;
}

const raw = [
  [1, 'Red Ikat Tie-Neck Kurti Set', 'Red ikat with a black woven panel down the front and a tie neck.', 1895, 'S M L XL XXL'],
  [2, 'Red Ikat Check-Panel Kurti Set', 'Red ikat with a black and white check panel.', 1995, 'S L XL XXL'],
  [3, 'Black Ikat Saffron Panel Kurti Set', 'Black ikat with an orange and yellow woven panel.', 1795, 'S L XL XXL'],
  [4, 'Blue Ikat Diamond Panel Kurti Set', 'Blue ikat with a diamond-motif centre panel.', 1795, 'S L XL XXL'],
  [5, 'Black Ikat Red Box Kurti Set', 'Black ikat with a red box print.', 1795, 'S M L XL XXL'],
  [6, 'Black Kurti Set with Red-Pink Panel', 'Black with a red and pink woven panel.', 1695, 'S M L XL'],
  [7, 'Red Kurti Set with Black-White Check', 'Red with a black and white check.', 1695, 'M L XL XXL'],
  [8, 'Maroon Ikat Zigzag Kurti Set', 'Maroon ikat with a beige zigzag along the sides.', 1695, 'M L XL XXL'],
  [9, 'Pink Kurti Set with Check Tie', 'Pink with a black and red check tie.', 1695, 'S M L XXL'],
  [10, 'Red Kurti Set with Orange Squares', 'Red with orange squares.', 1695, 'M L XL XXL'],
  [11, 'Pink-Maroon Cross Print Kurti Set', 'Pink and maroon cross print, by Samvastra.', 1695, 'S M L XL XXL'],
  [12, 'Grey-Pink Stripe Flower Kurti Set', 'Grey and pink stripes with flower squares.', 1695, 'S M L XL XXL'],
  [13, 'Blue-Red Check Kurti Set', 'Blue and red check with a navy back.', 1550, 'S L XXL'],
  [14, 'Navy-Pink Chevron Kurti Set', 'Navy and pink chevron with a black back.', 1550, 'S M L XL'],
];

export const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

// Colour families for "Shop by colour", read from each set's PDF description.
export const COLOURS = [
  { key: 'red', label: 'Reds & maroons', ids: [1, 2, 7, 8, 10] },
  { key: 'black', label: 'Blacks', ids: [3, 5, 6] },
  { key: 'blue', label: 'Blues & navies', ids: [4, 13, 14] },
  { key: 'pink', label: 'Pinks', ids: [9, 11, 12] },
];

export const products = raw.map(([id, name, desc, rate, sizes]) => ({
  id,
  colour: COLOURS.find((c) => c.ids.includes(id)).key,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  name,
  desc,
  price: shopPrice(rate),
  sizes: sizes.split(' '),
  images: [0, 1, 2].map((n) => `/products/${id}-${n}`),
}));

export const inr = (n) => '₹' + n.toLocaleString('en-IN');
