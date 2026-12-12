import { format, formatDistanceToNow, isValid } from "date-fns";

/**
 * Parse a timestamp into a valid Date instance or return null.
 */
export function toValidDate(value?: string | number | Date | null): Date | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return isValid(date) ? date : null;
}

/**
 * Safely format a date without throwing RangeError on invalid timestamps.
 */
export function safeFormatDate(
    value?: string | number | Date | null,
    pattern = "MMM d, yyyy",
    fallback = ""
): string {
    const date = toValidDate(value);
    return date ? format(date, pattern) : fallback;
}

/**
 * Safely compute relative distance string for a timestamp.
 */
export function safeFormatDistance(
    value?: string | number | Date | null,
    addSuffix = true,
    fallback = "just now"
): string {
    const date = toValidDate(value);
    return date ? formatDistanceToNow(date, { addSuffix }) : fallback;
}
