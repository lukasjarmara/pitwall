// The races every strategy script is judged on. `rain`: about how often it rains (0 never). `start`: hour of the day. `crew`: three drivers share each car. `qualifying` sets the grid.
export const EVENTS = {
  sprint: { name: '20-minute sprint', minutes: 20, seeds: 6, setups: [{ rain: 0, start: 14 }, { rain: 0, start: 11 }, { rain: 1.5, start: 15 }] },
  hour: { name: 'One hour', minutes: 60, seeds: 3, setups: [{ rain: 0, start: 14 }, { rain: 0.6, start: 17 }, { rain: 1.5, start: 12 }] },
  six: { name: 'Six hours', minutes: 360, crew: true, seeds: 1, setups: [{ rain: 0.4, start: 13 }, { rain: 0.8, start: 18 }] },
  weekend: { name: 'WEC weekend', minutes: 360, crew: true, qualifying: true, seeds: 1, setups: [{ rain: 0.2, start: 13 }, { rain: 0.6, start: 12 }] },
  day: { name: '24 hours', minutes: 1440, crew: true, seeds: 1, setups: [{ rain: 0.4, start: 16 }] },
};
// What a race needs to know of its event.
export const format = ({ minutes, crew, qualifying }) => ({ minutes, crew, qualifying });
export const STARTS = ['front', 'middle', 'back'];
