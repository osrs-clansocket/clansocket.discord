import { ChannelType, ThreadAutoArchiveDuration } from "discord.js";

const THREAD_TYPES = new Map<string, ChannelType>([
    ["public", ChannelType.PublicThread],
    ["private", ChannelType.PrivateThread],
    ["announcement", ChannelType.AnnouncementThread],
]);

const ARCHIVE_DURATIONS = new Set<number>([
    ThreadAutoArchiveDuration.OneHour,
    ThreadAutoArchiveDuration.OneDay,
    ThreadAutoArchiveDuration.ThreeDays,
    ThreadAutoArchiveDuration.OneWeek,
]);

export interface ThreadCreateFlags {
    type?: string | undefined;
    autoArchive?: number | undefined;
    attach?: string | undefined;
    tags?: string | undefined;
    message?: string | undefined;
}

export function checkThreadFlags(flags: ThreadCreateFlags, requiresMessage: boolean): string {
    if (requiresMessage && !flags.message) {
        throw new Error("forum/media channels require --message (initial post body)");
    }
    const threadTypeKey = flags.type ?? "public";
    if (!requiresMessage && !THREAD_TYPES.has(threadTypeKey)) {
        throw new Error(`--type must be public|private|announcement, got "${flags.type}"`);
    }
    if (flags.autoArchive !== undefined && !ARCHIVE_DURATIONS.has(flags.autoArchive)) {
        throw new Error(`--autoArchive must be ${[...ARCHIVE_DURATIONS].join(" | ")}`);
    }
    return threadTypeKey;
}
