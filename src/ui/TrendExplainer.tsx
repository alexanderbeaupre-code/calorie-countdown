import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { C, s } from './theme';

/** A folded "How trend weight works" note. */
export function TrendExplainer() {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' }}>
        <Text style={[s.dim, { color: C.glow }]}>{open ? '▾' : '▸'} How trend weight works</Text>
      </Pressable>
      {open && (
        <>
          <Text style={s.dim}>
            Your scale weight jumps 1–4 lb from day to day with water, salt, carbs and food still being digested. None of that is fat. So the app keeps a{' '}
            <Text style={{ fontWeight: '700' }}>trend weight</Text> that moves only 10% of the way toward each weigh-in.
          </Text>
          <Text style={s.dim}>
            Say your trend is 200.0 lb and a salty dinner shows 203 on the scale. The gap is 3 lb, so the trend moves 0.3 lb, to 200.3. If tomorrow reads 200 again, the trend moves back down a little. Real fat loss shows up as the scale staying lower day after day, and the trend follows it down steadily.
          </Text>
          <Text style={s.dim}>Each pound of trend change counts as about 3,500 calories. If the trend drops 0.2 lb in a day, that day was about a 700 calorie deficit, whatever the log says.</Text>
        </>
      )}
    </View>
  );
}
