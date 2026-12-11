/**
 * Common exercises with MET values (Compendium of Physical Activities). Calories are the net
 * extra burn: (MET − 1) × kg × hours, because your daily burn already counts resting.
 */
import type { Days } from './clock';

export type Intensity = { label: string; met: number };
export type Exercise = { key: string; name: string; words?: string; levels: Intensity[] };

export const EXERCISES: Exercise[] = [
  { key: 'walk', name: 'Walk', words: 'walking stroll', levels: [{ label: 'Easy, 2.5 mph', met: 3.0 }, { label: 'Moderate, 3 mph', met: 3.5 }, { label: 'Brisk, 3.5 mph', met: 4.3 }, { label: 'Fast, 4 mph', met: 5.0 }, { label: 'Uphill', met: 6.0 }] },
  { key: 'run', name: 'Run', words: 'running jog jogging', levels: [{ label: '5 mph (12 min/mi)', met: 8.3 }, { label: '6 mph (10 min/mi)', met: 9.8 }, { label: '7 mph (8:30 min/mi)', met: 11.0 }, { label: '8 mph (7:30 min/mi)', met: 11.8 }, { label: '10 mph (6 min/mi)', met: 14.5 }] },
  { key: 'cycle', name: 'Cycle', words: 'cycling bike biking bicycle', levels: [{ label: 'Leisure, under 10 mph', met: 4.0 }, { label: 'Moderate, 12–14 mph', met: 8.0 }, { label: 'Vigorous, 14–16 mph', met: 10.0 }, { label: 'Stationary, moderate', met: 6.8 }, { label: 'Stationary, vigorous', met: 8.8 }] },
  { key: 'spin', name: 'Spin class', words: 'cycling peloton indoor', levels: [{ label: 'Class', met: 8.5 }] },
  { key: 'strength', name: 'Strength training', words: 'weights lifting weightlifting gym resistance', levels: [{ label: 'Light to moderate', met: 3.5 }, { label: 'Vigorous', met: 6.0 }] },
  { key: 'hiit', name: 'HIIT / circuit training', words: 'crossfit bootcamp interval circuit', levels: [{ label: 'Moderate', met: 6.0 }, { label: 'Vigorous', met: 8.0 }] },
  { key: 'swim', name: 'Swim', words: 'swimming laps pool', levels: [{ label: 'Leisurely', met: 6.0 }, { label: 'Laps, moderate', met: 7.0 }, { label: 'Laps, vigorous', met: 9.8 }] },
  { key: 'elliptical', name: 'Elliptical', words: 'cross trainer', levels: [{ label: 'Moderate', met: 5.0 }, { label: 'Vigorous', met: 6.8 }] },
  { key: 'row', name: 'Rowing machine', words: 'rower erg', levels: [{ label: 'Moderate', met: 7.0 }, { label: 'Vigorous', met: 8.5 }] },
  { key: 'stairs', name: 'Stair climber', words: 'stairmaster stairs steps', levels: [{ label: 'Moderate', met: 9.0 }] },
  { key: 'hike', name: 'Hike', words: 'hiking trail', levels: [{ label: 'Trail', met: 6.0 }, { label: 'With a heavy pack', met: 7.8 }] },
  { key: 'yoga', name: 'Yoga', words: 'vinyasa hatha', levels: [{ label: 'Gentle (hatha)', met: 2.5 }, { label: 'Power / vinyasa', met: 4.0 }] },
  { key: 'pilates', name: 'Pilates', levels: [{ label: 'Class', met: 3.0 }] },
  { key: 'stretch', name: 'Stretching', words: 'mobility', levels: [{ label: 'Light', met: 2.3 }] },
  { key: 'jumprope', name: 'Jump rope', words: 'skipping', levels: [{ label: 'Moderate', met: 11.8 }] },
  { key: 'dance', name: 'Dance', words: 'dancing zumba', levels: [{ label: 'Moderate', met: 5.0 }, { label: 'Vigorous (Zumba)', met: 7.3 }] },
  { key: 'boxing', name: 'Boxing', words: 'kickboxing punching bag', levels: [{ label: 'Bag work', met: 5.5 }, { label: 'Sparring', met: 7.8 }] },
  { key: 'martial', name: 'Martial arts', words: 'karate judo jiu jitsu bjj taekwondo', levels: [{ label: 'Moderate', met: 5.3 }, { label: 'Vigorous', met: 10.3 }] },
  { key: 'basketball', name: 'Basketball', levels: [{ label: 'Shooting around', met: 4.5 }, { label: 'Game', met: 8.0 }] },
  { key: 'soccer', name: 'Soccer', words: 'football', levels: [{ label: 'Casual', met: 7.0 }, { label: 'Competitive', met: 10.0 }] },
  { key: 'tennis', name: 'Tennis', levels: [{ label: 'Doubles', met: 6.0 }, { label: 'Singles', met: 8.0 }] },
  { key: 'pickleball', name: 'Pickleball', levels: [{ label: 'Game', met: 4.5 }] },
  { key: 'golf', name: 'Golf', levels: [{ label: 'Walking, carrying clubs', met: 4.8 }, { label: 'With a cart', met: 3.5 }] },
  { key: 'climb', name: 'Rock climbing', words: 'bouldering climbing', levels: [{ label: 'Bouldering / indoor', met: 5.8 }, { label: 'Outdoor, ascending', met: 8.0 }] },
  { key: 'ski', name: 'Skiing', words: 'snowboarding snowboard', levels: [{ label: 'Downhill, moderate', met: 5.3 }, { label: 'Cross-country', met: 9.0 }] },
  { key: 'skate', name: 'Skating', words: 'ice skating rollerblading inline', levels: [{ label: 'Moderate', met: 7.0 }] },
  { key: 'house', name: 'Housework', words: 'cleaning chores vacuuming', levels: [{ label: 'General cleaning', met: 3.3 }] },
  { key: 'yard', name: 'Yard work', words: 'gardening mowing lawn raking', levels: [{ label: 'Gardening', met: 3.8 }, { label: 'Mowing (push mower)', met: 5.5 }] },
  { key: 'shovel', name: 'Shoveling snow', words: 'snow', levels: [{ label: 'By hand', met: 5.3 }] },
];

export const DEFAULT_EXERCISE_PILLS = ['walk', 'run', 'cycle'];

/** Net calories for minutes of an exercise at a body weight (lb). */
export const exerciseKcal = (met: number, minutes: number, weightLb: number) =>
  Math.max(0, Math.round((met - 1) * (weightLb / 2.2046) * (minutes / 60)));

export function searchExercises(q: string, limit = 8): Exercise[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return EXERCISES.filter((e) => {
    const hay = `${e.name} ${e.words ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).slice(0, limit);
}

/** The exercise a logged entry came from, by its label ("Run, 6 mph, 30 min"). */
export const exerciseOf = (label: string) => EXERCISES.find((e) => label === e.name || label.startsWith(`${e.name},`)) ?? null;

/**
 * Three quick picks: the most-logged over the last 60 days, topped up with the defaults.
 * `count` returns the keys found on a day; ties keep the default order.
 */
export function topThree(days: Days, todayK: string, count: (d: Days[string]) => string[], defaults: string[]): string[] {
  const n = new Map<string, number>();
  const since = new Date(todayK);
  since.setDate(since.getDate() - 60);
  const from = since.toISOString().slice(0, 10);
  for (const [k, d] of Object.entries(days)) if (k >= from && k <= todayK) for (const key of count(d)) n.set(key, (n.get(key) ?? 0) + 1);
  const ranked = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return [...new Set([...ranked, ...defaults])].slice(0, 3);
}
