//! When a reminder is due, and when it comes back.

use serde::{Deserialize, Serialize};

const MINUTE_MS: i64 = 60_000;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    /// The time the user asked for, in Unix milliseconds.
    pub at: i64,
    /// How long to wait before showing it again if nobody acknowledges it.
    pub nag_minutes: u32,
    /// The next time to show it. Equal to `at` until it first goes off.
    pub next_at: i64,
}

impl Reminder {
    pub fn new(at: i64, nag_minutes: u32) -> Self {
        Self {
            at,
            nag_minutes: nag_minutes.max(1),
            next_at: at,
        }
    }

    pub fn is_due(&self, now: i64) -> bool {
        self.next_at <= now
    }

    /// Counted from now, not from the missed time, so a Mac that slept through
    /// several repeats shows one reminder on wake instead of a burst.
    pub fn postpone(&mut self, now: i64) {
        self.next_at = now + i64::from(self.nag_minutes) * MINUTE_MS;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn is_due_only_from_its_time_onwards() {
        let reminder = Reminder::new(1_000, 10);
        assert!(!reminder.is_due(999));
        assert!(reminder.is_due(1_000));
    }

    #[test]
    fn comes_back_after_the_nag_interval() {
        let mut reminder = Reminder::new(0, 10);
        reminder.postpone(5_000);
        assert!(!reminder.is_due(5_000 + 10 * MINUTE_MS - 1));
        assert!(reminder.is_due(5_000 + 10 * MINUTE_MS));
        assert_eq!(reminder.at, 0);
    }

    #[test]
    fn missed_repeats_collapse_into_one_after_sleep() {
        let mut reminder = Reminder::new(0, 10);
        let woke = 8 * 60 * MINUTE_MS;
        assert!(reminder.is_due(woke));
        reminder.postpone(woke);
        assert!(!reminder.is_due(woke + 1));
    }

    #[test]
    fn a_zero_interval_cannot_fire_continuously() {
        assert_eq!(Reminder::new(0, 0).nag_minutes, 1);
    }
}
