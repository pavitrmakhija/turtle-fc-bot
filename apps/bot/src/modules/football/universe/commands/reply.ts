import {
  MessageFlags,
  type ChatInputCommandInteraction,
  type InteractionEditReplyOptions,
  type InteractionReplyOptions,
} from "discord.js";

export type CommandReplyPayload =
  | string
  | (Omit<InteractionReplyOptions, "ephemeral" | "withResponse"> & { ephemeral?: boolean });

/**
 * Replies or edits cleanly whether or not the slash command has already been deferred.
 * Converts legacy `{ ephemeral: true }` into Discord v14+ `flags: MessageFlags.Ephemeral`.
 */
export async function respond(
  interaction: ChatInputCommandInteraction,
  payload: CommandReplyPayload,
): Promise<void> {
  const raw = typeof payload === "string" ? { content: payload } : payload;
  const { ephemeral, flags, ...rest } = raw as InteractionReplyOptions & { ephemeral?: boolean };

  if (interaction.deferred || interaction.replied) {
    const editPayload: InteractionEditReplyOptions = {
      ...(rest.content !== undefined ? { content: rest.content } : {}),
      ...(rest.embeds !== undefined ? { embeds: rest.embeds } : {}),
      ...(rest.components !== undefined ? { components: rest.components } : {}),
      ...(rest.files !== undefined ? { files: rest.files } : {}),
      ...(rest.allowedMentions !== undefined ? { allowedMentions: rest.allowedMentions } : {}),
    };
    await interaction.editReply(editPayload);
    return;
  }

  const resolvedFlags = flags ?? (ephemeral ? MessageFlags.Ephemeral : undefined);
  await interaction.reply({
    ...rest,
    ...(resolvedFlags !== undefined ? { flags: resolvedFlags } : {}),
  });
}
