import '@testing-library/jest-native/extend-expect';
import { AccessibilityInfo, AppState } from 'react-native';

// Rendered app tests start in the foreground. Individual lifecycle regressions
// deliberately replace this value with inactive/background/unknown states.
Object.defineProperty(AppState, 'currentState', { configurable: true, writable: true, value: 'active' });

// Tests read the settled screen: with reduced motion a sheet opens and closes at once.
// motion.test.tsx turns motion back on for the parts that move.
jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
