/**
 * After at least one whole calendar day with nothing logged, ask once how those days should count:
 * the same chips as the Calendar (Don't count, Maintenance, Fasted, Went wild). Went wild covers up to 7 days.
 */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { addDays, parseKey, todayKey } from '@/core/clock';
import { missedDays, WILD_MAX_DAYS } from '@/core/wild';
import { useStore } from '@/data/store';

import { Button } from './Button';
import { CountChips, type CountChoice } from './CountChips';
import { C, F, s } from './theme';
import { WentWild } from './WentWild';

const name = (k: string) => parseKey(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export function MissedDays() {
  const { rawProfile, days, setDayStatus, setPrefs } = useStore();
  const [later, setLater] = useState(false);
  const [wild, setWild] = useState(false);
  if (!rawProfile || later) return null;
  const missed = missedDays(days, todayKey(rawProfile), rawProfile.missedAsked, addDays);
  if (!missed.length) return null;
  const n = missed.length;
  const last = missed[n - 1];
  const tooLong = n > WILD_MAX_DAYS;
  const wildOn = rawProfile.wentWild !== false;
  const done = () => { setWild(false); setPrefs({ missedAsked: last }); };
  const pick = (c: CountChoice) => {
    if (c === 'wild') { setWild(true); return; }
    for (const k of missed) setDayStatus(k, c === 'fast' || c === 'skip' ? c : null);
    done();
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setLater(true)}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <View accessibilityRole="alert" style={{ width: '100%', maxWidth: 460, maxHeight: '90%', backgroundColor: C.panel, borderRadius: 16, borderWidth: 1, borderColor: C.line }}>
          <ScrollView contentContainerStyle={{ padding: 18, gap: 12 }} keyboardShouldPersistTaps="handled">
            <Text style={{ fontFamily: F.digits, fontSize: 18, color: C.ink }}>
              {n === 1 ? `Nothing logged ${name(missed[0])}` : `Nothing logged ${name(missed[0])} – ${name(last)} (${n} days)`}
            </Text>
            {!wild && (
              <>
                <Text style={[s.dim, { color: C.ink, lineHeight: 20 }]}>How should {n === 1 ? 'it' : 'these days'} count?</Text>
                <CountChips choices={['skip', 'maint', 'fast', ...(wildOn ? ['wild' as const] : [])]} disabled={tooLong ? ['wild'] : []} onPick={pick} />
                <Text style={[s.dim, { lineHeight: 19 }]}>
                  {!wildOn
                    ? 'You can change any day later on the Calendar.'
                    : tooLong
                      ? 'Went wild covers up to 7 days at a time, since that’s about as far back as anyone remembers. You can still use it on any single missing day, and change any day, from the Calendar.'
                      : 'Went wild estimates up to 7 days from one description. You can change any day later, or use Went wild on a single day, from the Calendar.'}
                </Text>
                <Pressable onPress={() => setLater(true)} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 36, justifyContent: 'center' }}>
                  <Text style={s.dim}>Not now</Text>
                </Pressable>
              </>
            )}
            {wild && (
              <>
                <WentWild day={missed[0]} range={missed} onDone={done} />
                <Button label="Back" onPress={() => setWild(false)} />
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
