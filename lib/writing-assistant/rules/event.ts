import { evaluateCoverImageAlt } from './long-form';
import type { AssistantFinding, AssistantInput, AssistantRule, EventEntityMeta } from '../types';

export const EVENT_SUMMARY_MIN_CHARS = 40;
export const EVENT_SUMMARY_MAX_CHARS = 300;

function readEventMeta(input: AssistantInput): EventEntityMeta {
  if (input.entityMeta && 'format' in input.entityMeta) {
    return input.entityMeta;
  }
  return {};
}

function isHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidTimeZone(tz: string): boolean {
  if (!tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

export const eventScheduleRule: AssistantRule = {
  id: 'event.schedule',
  run(input: AssistantInput): AssistantFinding {
    const meta = readEventMeta(input);
    const startAt = meta.startAt?.trim() ?? '';
    const endAt = meta.endAt?.trim() ?? '';
    const timeZone = meta.timeZone?.trim() ?? '';

    if (!startAt) {
      return {
        ruleId: 'event.schedule',
        severity: 'warning',
        targetField: 'startAt',
        message: 'Start date and time are missing.',
        hint: 'Set when the event begins.',
      };
    }

    if (!endAt) {
      return {
        ruleId: 'event.schedule',
        severity: 'warning',
        targetField: 'endAt',
        message: 'End date and time are missing.',
        hint: 'Set when the event ends so attendees know the duration.',
      };
    }

    const startMs = Date.parse(`${startAt}:00Z`);
    const endMs = Date.parse(`${endAt}:00Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      return {
        ruleId: 'event.schedule',
        severity: 'warning',
        targetField: !Number.isFinite(startMs) ? 'startAt' : 'endAt',
        message: 'Event start or end time is not valid.',
        hint: 'Pick a valid date and time for both fields.',
      };
    }

    if (endMs <= startMs) {
      return {
        ruleId: 'event.schedule',
        severity: 'warning',
        targetField: 'endAt',
        message: 'End time must be after the start time.',
        hint: 'Adjust the start or end date/time so the schedule is chronological.',
      };
    }

    if (!timeZone || !isValidTimeZone(timeZone)) {
      return {
        ruleId: 'event.schedule',
        severity: 'warning',
        targetField: 'timeZone',
        message: timeZone ? `"${timeZone}" is not a valid IANA time zone.` : 'Time zone is missing.',
        hint: 'Use a valid IANA identifier such as UTC or Asia/Kolkata.',
      };
    }

    return {
      ruleId: 'event.schedule',
      severity: 'pass',
      targetField: 'startAt',
      message: `Event schedule and time zone (${timeZone}) look complete.`,
    };
  },
};

export const eventLocationRule: AssistantRule = {
  id: 'event.location',
  run(input: AssistantInput): AssistantFinding {
    const meta = readEventMeta(input);
    const format = meta.format ?? 'online';
    const location = meta.location?.trim() ?? '';
    const onlineUrl = meta.onlineUrl?.trim() ?? '';

    const needsLocation = format === 'in-person' || format === 'hybrid';
    const needsOnlineUrl = format === 'online' || format === 'hybrid';

    if (needsLocation && !location) {
      return {
        ruleId: 'event.location',
        severity: 'warning',
        targetField: 'location',
        message:
          format === 'hybrid'
            ? 'Hybrid event is missing a venue address.'
            : 'In-person event is missing a venue address.',
        hint: 'Add the venue name and street/city address.',
      };
    }

    if (needsOnlineUrl && !onlineUrl) {
      return {
        ruleId: 'event.location',
        severity: 'warning',
        targetField: 'onlineUrl',
        message:
          format === 'hybrid'
            ? 'Hybrid event is missing an online join URL.'
            : 'Online event is missing a join URL.',
        hint: 'Add a full https:// link attendees can use to join.',
      };
    }

    if (needsOnlineUrl && !isHttpUrl(onlineUrl)) {
      return {
        ruleId: 'event.location',
        severity: 'warning',
        targetField: 'onlineUrl',
        message: 'Online event URL must start with http:// or https://.',
        hint: 'Enter a complete link so attendees can open it directly.',
      };
    }

    return {
      ruleId: 'event.location',
      severity: 'pass',
      targetField: needsLocation ? 'location' : 'onlineUrl',
      message:
        format === 'hybrid'
          ? 'Venue address and online URL are both filled in.'
          : format === 'in-person'
            ? 'Venue address is filled in.'
            : 'Online event URL looks valid.',
    };
  },
};

export const eventSummaryRule: AssistantRule = {
  id: 'event.summary',
  run(input: AssistantInput): AssistantFinding {
    const summary = input.summary.trim();
    if (!summary) {
      return {
        ruleId: 'event.summary',
        severity: 'warning',
        targetField: 'summary',
        message: 'Event summary is empty.',
        hint: `Add a clear ${EVENT_SUMMARY_MIN_CHARS}–${EVENT_SUMMARY_MAX_CHARS} char introduction for event cards.`,
      };
    }

    if (summary.length < EVENT_SUMMARY_MIN_CHARS) {
      return {
        ruleId: 'event.summary',
        severity: 'warning',
        targetField: 'summary',
        message: `Event summary is brief (${summary.length} chars; aim for ${EVENT_SUMMARY_MIN_CHARS}–${EVENT_SUMMARY_MAX_CHARS}).`,
        hint: 'Briefly explain who the event is for and what attendees will learn.',
      };
    }

    if (summary.length > EVENT_SUMMARY_MAX_CHARS) {
      return {
        ruleId: 'event.summary',
        severity: 'warning',
        targetField: 'summary',
        message: `Event summary is long (${summary.length} chars; aim for ${EVENT_SUMMARY_MIN_CHARS}–${EVENT_SUMMARY_MAX_CHARS}).`,
        hint: 'Trim it so the event card stays easy to scan.',
      };
    }

    return {
      ruleId: 'event.summary',
      severity: 'pass',
      targetField: 'summary',
      message: `Event summary length looks good (${summary.length} chars).`,
    };
  },
};

export const eventCoverAltRule: AssistantRule = {
  id: 'event.cover_image',
  run(input: AssistantInput): AssistantFinding[] {
    if (!input.media?.coverUrl?.trim()) {
      return [
        {
          ruleId: 'event.cover_image',
          severity: 'warning',
          targetField: 'imageUrl',
          message: 'Cover image is missing.',
          hint: 'Upload a cover image or paste an image URL for the event card.',
        },
      ];
    }

    const finding = evaluateCoverImageAlt(input, 'event.cover_image_alt', {
      noun: 'description',
      missingHint: 'Fill in the Image description field to describe the cover image for screen readers.',
      passMessage: 'Cover image description is filled in.',
    });
    return finding ? [finding] : [];
  },
};

export const eventRules: AssistantRule[] = [
  eventScheduleRule,
  eventLocationRule,
  eventSummaryRule,
  eventCoverAltRule,
];
