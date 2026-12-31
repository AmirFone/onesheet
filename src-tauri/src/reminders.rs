//! When a reminder is due, and when it comes back.

use chrono::{DateTime, Datelike, Local, NaiveDate, TimeZone, Weekday};
use serde::{Deserialize, Serialize};

const MINUTE_MS: i64 = 60_000;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Repeat {
    Daily,
    Weekdays,
    Weekly,
    Monthly,
    Yearly,
}

impl Repeat {
    /// Months without a 31st are skipped, so the day never creeps earlier.
    fn falls_on(self, date: NaiveDate, first: NaiveDate) -> bool {
        match self {
            Self::Daily => true,
            Self::Weekdays => !matches!(date.weekday(), Weekday::Sat | Weekday::Sun),
            Self::Weekly => date.weekday() == first.weekday(),
            Self::Monthly => date.day() == first.day(),
            Self::Yearly => date.day() == first.day() && date.month() == first.month(),
        }
    }

    /// The first date after `now`, at the same time of day by the clock on the wall.
    fn next(self, first: DateTime<Local>, now: DateTime<Local>) -> Option<DateTime<Local>> {
        first
            .max(now)
            .date_naive()
            .iter_days()
            .filter(|date| self.falls_on(*date, first.date_naive()))
            .filter_map(|date| {
                Local
                    .from_local_datetime(&date.and_time(first.time()))
                    .earliest()
            })
            .find(|at| *at > now && *at > first)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    /// The time the user asked for, in Unix milliseconds.
    pub at: i64,
    /// How long to wait before showing it again if nobody acknowledges it.
    pub nag_minutes: u32,
    /// The next time to show it. Equal to `at` until it first goes off.
    pub next_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeat: Option<Repeat>,
}

impl Reminder {
    pub fn new(at: i64, nag_minutes: u32, repeat: Option<Repeat>) -> Self {
        Self {
            at,
            nag_minutes: nag_minutes.max(1),
            next_at: at,
            repeat,
        }
    }

    /// What is left once it is answered: its next date, or nothing.
    pub fn answered(&self, now: i64) -> Option<Self> {
        let local = |ms| Local.timestamp_millis_opt(ms).single();
        let next = self.repeat?.next(local(self.at)?, local(now)?)?;
        Some(Self::new(
            next.timestamp_millis(),
            self.nag_minutes,
            self.repeat,
        ))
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
        let reminder = Reminder::new(1_000, 10, None);
        assert!(!reminder.is_due(999));
        assert!(reminder.is_due(1_000));
    }

    #[test]
    fn comes_back_after_the_nag_interval() {
        let mut reminder = Reminder::new(0, 10, None);
        reminder.postpone(5_000);
        assert!(!reminder.is_due(5_000 + 10 * MINUTE_MS - 1));
        assert!(reminder.is_due(5_000 + 10 * MINUTE_MS));
        assert_eq!(reminder.at, 0);
    }

    #[test]
    fn missed_repeats_collapse_into_one_after_sleep() {
        let mut reminder = Reminder::new(0, 10, None);
        let woke = 8 * 60 * MINUTE_MS;
        assert!(reminder.is_due(woke));
        reminder.postpone(woke);
        assert!(!reminder.is_due(woke + 1));
    }

    #[test]
    fn a_zero_interval_cannot_fire_continuously() {
        assert_eq!(Reminder::new(0, 0, None).nag_minutes, 1);
    }

    fn local(year: i32, month: u32, day: u32, hour: u32) -> i64 {
        Local
            .with_ymd_and_hms(year, month, day, hour, 0, 0)
            .unwrap()
            .timestamp_millis()
    }

    fn after(repeat: Repeat, at: i64, now: i64) -> i64 {
        Reminder::new(at, 10, Some(repeat))
            .answered(now)
            .unwrap()
            .at
    }

    #[test]
    fn answering_ends_a_reminder_that_does_not_repeat() {
        assert_eq!(Reminder::new(0, 10, None).answered(1), None);
    }

    #[test]
    fn answering_a_repeating_reminder_moves_it_to_its_next_date() {
        let thursday = local(2026, 12, 31, 9);
        let now = thursday + MINUTE_MS;
        assert_eq!(after(Repeat::Daily, thursday, now), local(2027, 1, 1, 9));
        assert_eq!(after(Repeat::Weekly, thursday, now), local(2027, 1, 7, 9));
        assert_eq!(after(Repeat::Monthly, thursday, now), local(2027, 1, 31, 9));
        assert_eq!(after(Repeat::Yearly, thursday, now), local(2027, 12, 31, 9));
    }

    #[test]
    fn weekdays_skip_the_weekend() {
        let friday = local(2027, 1, 1, 9);
        assert_eq!(
            after(Repeat::Weekdays, friday, friday),
            local(2027, 1, 4, 9)
        );
    }

    #[test]
    fn the_31st_skips_short_months_and_stays_the_31st() {
        let january = local(2027, 1, 31, 9);
        assert_eq!(
            after(Repeat::Monthly, january, january),
            local(2027, 3, 31, 9)
        );
    }

    #[test]
    fn dates_missed_while_away_are_not_replayed() {
        let at = local(2026, 12, 1, 9);
        let back = local(2026, 12, 20, 12);
        assert_eq!(after(Repeat::Daily, at, back), local(2026, 12, 21, 9));
    }

    #[test]
    fn answering_early_still_moves_past_the_coming_date() {
        let at = local(2026, 12, 31, 9);
        assert_eq!(
            after(Repeat::Daily, at, at - MINUTE_MS),
            local(2027, 1, 1, 9)
        );
    }

    #[test]
    fn keeps_its_clock_time_across_a_daylight_saving_change() {
        let at = local(2027, 3, 13, 9);
        assert_eq!(after(Repeat::Daily, at, at), local(2027, 3, 14, 9));
    }

    #[test]
    fn reads_reminders_saved_before_repeats_existed() {
        let old = r#"{"at":1,"nagMinutes":10,"nextAt":1}"#;
        let read: Reminder = serde_json::from_str(old).unwrap();
        assert_eq!(read, Reminder::new(1, 10, None));
    }
}
