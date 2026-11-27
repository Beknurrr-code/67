// Новые районы v4 (bbox: [запад, юг, восток, север]). Частный сектор проверен по OSM (Overpass) и распределению площадей контуров — см. spec.md.
export const NEW_DISTRICTS = [
  { city: 'astana', id: 'prigorodny', bbox: [71.419, 51.0375, 71.442, 51.0485] },
  { city: 'astana', id: 'telmana', bbox: [71.474, 51.0900, 71.497, 51.1007] },
  { city: 'astana', id: 'michurino', bbox: [71.629, 51.107, 71.657, 51.125] },
  { city: 'almaty', id: 'kalkaman', bbox: [76.795, 43.219, 76.813, 43.231] },
  { city: 'almaty', id: 'shanyrak', bbox: [76.853, 43.285, 76.870, 43.297] },
  { city: 'karaganda', id: 'sortirovka', bbox: [73.195, 49.960, 73.225, 49.976] },
  { city: 'shymkent', id: 'kaitpas', bbox: [69.632, 42.374, 69.656, 42.386] },
  { city: 'kostanay', id: 'narimanovka', bbox: [63.619, 53.193, 63.641, 53.2056] },
  { city: 'ust-kamenogorsk', id: 'akhmirovo', bbox: [82.508, 49.936, 82.540, 49.952] },
];
