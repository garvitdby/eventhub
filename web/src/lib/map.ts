// Map helpers with no imports: the page script, the server and the tests all use them.
type Place = { venue: string | null; lat: number; lng: number };

/** Points that sources use when they know only the city. Real venues sit elsewhere. */
const CENTRES = [
	[28.6139, 77.209], // Delhi
	[28.4595, 77.0266], // Gurugram
	[28.5355, 77.391], // Noida
	[12.9716, 77.5946], // Bengaluru
	[19.076, 72.8777], // Mumbai
	[17.385, 78.4867], // Hyderabad
	[17.4065, 78.4772], // Hyderabad, as AllEvents has it
];
const WIDE = new Set(
	'india new delhi ncr gurugram gurgaon noida greater ghaziabad faridabad haryana uttar pradesh bengaluru bangalore karnataka mumbai navi maharashtra hyderabad telangana'.split(' '),
);

/** The source gave only a city, or hides the address: the point is not the venue. */
export function isApproximate({ venue, lat, lng }: Place) {
	if (CENTRES.some(([a, b]) => Math.abs(lat - a) < 0.0006 && Math.abs(lng - b) < 0.0006)) return true;
	if (!venue || /to be (announced|revealed)/i.test(venue)) return true;
	return venue
		.toLowerCase()
		.split(/[\s,.:()-]+/)
		.every((w) => !w || WIDE.has(w));
}

/** Groups points closer than `radius` pixels, so their pins don't overlap. Returns indexes; the first in each group is its anchor. */
export function cluster(points: { x: number; y: number }[], radius: number) {
	const groups: number[][] = [];
	points.forEach((p, i) => {
		const near = groups.find(([a]) => Math.hypot(points[a].x - p.x, points[a].y - p.y) < radius);
		if (near) near.push(i);
		else groups.push([i]);
	});
	return groups;
}

/** [west, south, east, north] around most points: a few far-off venues shouldn't zoom the whole city out. */
export function mainArea(points: { lat: number; lng: number }[]): [number, number, number, number] {
	const skip = Math.floor(points.length * 0.05);
	const ends = (key: 'lat' | 'lng') => {
		const v = points.map((p) => p[key]).sort((a, b) => a - b);
		return [v[skip], v[v.length - 1 - skip]];
	};
	const [south, north] = ends('lat');
	const [west, east] = ends('lng');
	return [west, south, east, north];
}
