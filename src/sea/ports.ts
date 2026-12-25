import type { LngLat } from '../geo'

export interface Port { name: string; at: LngLat }

const LIST: Record<string, [number, number]> = {
  // Europe
  Southampton: [-1.4, 50.9], Dover: [1.33, 51.12], Liverpool: [-3.0, 53.45], Dublin: [-6.2, 53.35], Cork: [-8.29, 51.85], Edinburgh: [-3.18, 55.98], Reykjavik: [-21.94, 64.15],
  Rotterdam: [4.3, 51.95], Antwerp: [4.32, 51.28], Hamburg: [9.93, 53.54], Bergen: [5.31, 60.39], Oslo: [10.74, 59.9], Tromsø: [18.96, 69.65], Copenhagen: [12.6, 55.7], Gothenburg: [11.9, 57.7],
  Stockholm: [18.1, 59.32], Helsinki: [24.96, 60.16], Tallinn: [24.77, 59.45], 'Saint Petersburg': [30.2, 59.9], Riga: [24.09, 57.0], Gdańsk: [18.67, 54.4], Rostock: [12.1, 54.15],
  'Le Havre': [0.12, 49.48], Brest: [-4.48, 48.38], Bordeaux: [-0.55, 44.88], Bilbao: [-3.05, 43.35], Porto: [-8.7, 41.18], Lisbon: [-9.13, 38.7], Cádiz: [-6.29, 36.53], Algeciras: [-5.44, 36.13],
  Valencia: [-0.32, 39.45], Barcelona: [2.17, 41.35], Marseille: [5.35, 43.31], Genoa: [8.92, 44.41], Civitavecchia: [11.78, 42.09], Naples: [14.26, 40.84], Palermo: [13.37, 38.13], Venice: [12.25, 45.45], Trieste: [13.76, 45.65],
  Split: [16.44, 43.5], Piraeus: [23.63, 37.94], Thessaloniki: [22.93, 40.63], Istanbul: [28.98, 41.02], Izmir: [27.14, 38.44], Constanța: [28.66, 44.17], Odesa: [30.75, 46.49], Valletta: [14.51, 35.89], Limassol: [33.02, 34.66],
  'Las Palmas': [-15.41, 28.14], 'Ponta Delgada': [-25.67, 37.74],
  // Africa
  Tangier: [-5.8, 35.79], Casablanca: [-7.6, 33.6], Algiers: [3.07, 36.77], Tunis: [10.3, 36.81], Alexandria: [29.88, 31.19], 'Port Said': [32.31, 31.26], Suez: [32.55, 29.94], 'Port Sudan': [37.23, 19.61],
  Djibouti: [43.14, 11.6], Mombasa: [39.65, -4.05], 'Dar es Salaam': [39.29, -6.82], Maputo: [32.56, -25.97], Durban: [31.03, -29.87], 'Port Elizabeth': [25.63, -33.95], 'Cape Town': [18.43, -33.91],
  'Walvis Bay': [14.49, -22.95], Luanda: [13.24, -8.79], Lagos: [3.37, 6.44], Accra: [0.01, 5.63], Abidjan: [-4.02, 5.29], Dakar: [-17.42, 14.68], Toamasina: [49.42, -18.15], 'Port Louis': [57.5, -20.16], Victoria: [55.46, -4.62],
  // Middle East and Asia
  Haifa: [35.0, 32.82], Beirut: [35.52, 33.9], Jeddah: [39.16, 21.48], Aqaba: [35.0, 29.52], Salalah: [54.0, 16.94], Muscat: [58.57, 23.62], Dubai: [55.27, 25.27], Doha: [51.55, 25.3], Kuwait: [47.93, 29.35], 'Bandar Abbas': [56.2, 27.15],
  Karachi: [66.97, 24.84], Mumbai: [72.84, 18.95], Kochi: [76.26, 9.97], Colombo: [79.85, 6.95], Malé: [73.51, 4.18], Chennai: [80.29, 13.1], Chittagong: [91.8, 22.31], Yangon: [96.17, 16.77], Phuket: [98.4, 7.83],
  Penang: [100.35, 5.42], Singapore: [103.84, 1.26], Bangkok: [100.88, 13.08], 'Ho Chi Minh City': [107.03, 10.5], 'Hai Phong': [106.68, 20.87], 'Hong Kong': [114.17, 22.3], Manila: [120.96, 14.59], Kaohsiung: [120.28, 22.61],
  Shanghai: [121.8, 31.2], Tianjin: [117.75, 38.98], Dalian: [121.65, 38.93], Busan: [129.04, 35.1], Vladivostok: [131.89, 43.11], Magadan: [150.8, 59.54], Tokyo: [139.78, 35.62], Osaka: [135.43, 34.64], Hakodate: [140.72, 41.77], Naha: [127.67, 26.21],
  Jakarta: [106.88, -6.1], Bali: [115.21, -8.75], Makassar: [119.4, -5.13], 'Kota Kinabalu': [116.07, 5.99],
  // Oceania
  Darwin: [130.85, -12.47], Fremantle: [115.74, -32.05], Adelaide: [138.51, -34.78], Melbourne: [144.93, -37.84], Hobart: [147.34, -42.88], Sydney: [151.2, -33.86], Brisbane: [153.17, -27.38], Cairns: [145.78, -16.93],
  Auckland: [174.77, -36.84], Wellington: [174.78, -41.28], Lyttelton: [172.72, -43.61], 'Port Moresby': [147.15, -9.47], Suva: [178.42, -18.13], Nouméa: [166.43, -22.27], Papeete: [-149.57, -17.54], Honolulu: [-157.87, 21.3], Guam: [144.65, 13.46],
  // The Americas
  Anchorage: [-149.89, 61.24], Vancouver: [-123.1, 49.29], Seattle: [-122.35, 47.6], 'San Francisco': [-122.4, 37.8], 'Los Angeles': [-118.27, 33.74], Ensenada: [-116.62, 31.86], Manzanillo: [-104.32, 19.06], Balboa: [-79.57, 8.96],
  Colón: [-79.9, 9.36], Cartagena: [-75.53, 10.4], Buenaventura: [-77.08, 3.89], Guayaquil: [-79.91, -2.28], Callao: [-77.15, -12.05], Antofagasta: [-70.41, -23.65], Valparaíso: [-71.62, -33.04], 'Punta Arenas': [-70.9, -53.16], Ushuaia: [-68.3, -54.81],
  'Buenos Aires': [-58.36, -34.58], Montevideo: [-56.21, -34.9], Santos: [-46.31, -23.97], 'Rio de Janeiro': [-43.18, -22.89], Salvador: [-38.51, -12.96], Recife: [-34.87, -8.05], Belém: [-48.5, -1.45], Georgetown: [-58.16, 6.82],
  Havana: [-82.34, 23.14], Kingston: [-76.82, 17.96], 'Santo Domingo': [-69.88, 18.47], 'San Juan': [-66.09, 18.46], Bridgetown: [-59.62, 13.1], Veracruz: [-96.13, 19.2], Houston: [-94.9, 29.35], 'New Orleans': [-90.06, 29.95],
  Miami: [-80.17, 25.77], Charleston: [-79.92, 32.78], Baltimore: [-76.55, 39.25], 'New York': [-74.04, 40.66], Boston: [-71.03, 42.35], Halifax: [-63.57, 44.64], "St. John's": [-52.7, 47.56], Nuuk: [-51.73, 64.17], Stanley: [-57.85, -51.69],
}

export const PORTS: Port[] = Object.entries(LIST).map(([name, at]) => ({ name, at }))
