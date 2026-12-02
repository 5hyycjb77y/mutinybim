"""Unit checks for the lumped Station 0 truck node."""
import unittest

from station0_trucks import Case
from truck_node import TruckInputs, advance, decay_factor, exchange_lines


class TruckNodeTest(unittest.TestCase):
    def setUp(self):
        self.inputs = TruckInputs()
        self.seconds = 60
        self.capacity = self.inputs.capacity
        self.inside = decay_factor(self.inputs, self.inputs.inside_w_m2_k, self.seconds)
        self.outside = decay_factor(self.inputs, self.inputs.outside_w_m2_k, self.seconds)

    def test_away_has_no_bay_exchange(self):
        t, bay, outdoor = advance(15, -38, self.outside, self.capacity, self.seconds, True)
        self.assertEqual(bay, 0)
        self.assertLess(outdoor, 0)
        self.assertAlmostEqual(t, 13.6914253375, places=6)

    def test_storage_balances_bay_and_outdoor_over_a_cycle(self):
        away, bay1, outdoor1 = advance(15, -38, self.outside, self.capacity, self.seconds, True)
        returned, bay2, outdoor2 = advance(away, 15, self.inside, self.capacity, self.seconds, False)
        self.assertEqual(outdoor2, 0)
        self.assertAlmostEqual(self.capacity * (returned - 15),
                               (outdoor1 + outdoor2 - bay1 - bay2) * self.seconds, places=7)

    def test_parked_relaxes_to_bay_air(self):
        truck = -26
        for _ in range(24 * 60):
            updated, bay, outdoor = advance(truck, 15, self.inside, self.capacity, self.seconds, False)
            self.assertGreater(updated, truck)
            self.assertLess(updated, 15)
            self.assertLess(bay, 0)
            self.assertEqual(outdoor, 0)
            truck = updated
        self.assertAlmostEqual(truck, 15, delta=0.01)

    def test_ems_uses_the_same_exact_step(self):
        # The emitter uses expm1 while the independent reference uses exp.
        lines = exchange_lines("Truck1", self.inputs, self.seconds)
        self.assertAlmostEqual(float(lines[3].split()[-1]), 1 - self.outside, places=15)
        self.assertAlmostEqual(float(lines[6].split()[-1]), 1 - self.inside, places=15)

    def test_overlap_is_detected_for_both_long_call_durations(self):
        for out in (60, 120):
            self.assertFalse(Case("simple", "three", out, 1, "deployed").feasible)
            self.assertTrue(Case("simple", "three", out, 1, "parked").feasible)
        self.assertTrue(Case("simple", "three", 20, 1, "deployed").feasible)


if __name__ == "__main__":
    unittest.main()
