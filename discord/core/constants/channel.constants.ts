import { ChannelType, type CategoryChannelType } from "discord.js";

export const CHANNEL_TYPES: Record<string, CategoryChannelType> = {
    text: ChannelType.GuildText,
    voice: ChannelType.GuildVoice,
    forum: ChannelType.GuildForum,
    announcement: ChannelType.GuildAnnouncement,
    stage: ChannelType.GuildStageVoice,
    media: ChannelType.GuildMedia,
};

export const CHANNEL_LABELS: Record<number, string> = {
    ...Object.fromEntries(Object.entries(CHANNEL_TYPES).map(([label, type]) => [type, label])),
    [ChannelType.GuildCategory]: "category",
};

export const THREAD_LABELS: Record<number, string> = {
    [ChannelType.PublicThread]: "thread-public",
    [ChannelType.PrivateThread]: "thread-private",
    [ChannelType.AnnouncementThread]: "thread-announcement",
};
