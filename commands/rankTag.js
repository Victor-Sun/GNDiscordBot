const { InteractionContextType, SlashCommandBuilder } = require('discord.js');
const BotPermissions = require('../models/BotPermissions');
const RankTags = require('../models/RankTags');
const { canSeeMembers, formatTag, syncGuild } = require('../helpers/rankTags');
const { messages, permissionNames } = require('../strings');

const MAX_TAG_LENGTH = 12;
const MAX_NAMES_SHOWN = 20;

async function canEditTags(userId) {
    for (const name of [permissionNames.editRankTags, permissionNames.editBotPerms]) {
        const permission = await BotPermissions.findOne({ name, userId });
        if (permission && permission.value) return true;
    }
    return false;
}

async function listTags(interaction) {
    const roles = interaction.guild.roles.cache;
    const tags = (await RankTags.find({ guildId: interaction.guildId }))
        .filter(({ roleId }) => roles.has(roleId))
        .sort((a, b) => roles.get(b.roleId).comparePositionTo(roles.get(a.roleId)));

    // Discord allows 2000 characters in a message
    let list = '';
    for (const { roleId, tag } of tags) {
        const line = `${formatTag(tag)} <@&${roleId}>\n`;
        if (list.length + line.length > 1900) {
            list += '…';
            break;
        }
        list += line;
    }
    return interaction.editReply(list || 'No roles have a tag yet. Add one with `/ranktag add`.');
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ranktag')
        .setDescription('Show a tag in the nickname of everyone with a role')
        .setContexts(InteractionContextType.Guild)
        .addSubcommand(subcommand => subcommand
            .setName('add')
            .setDescription('Add or change the tag of a role')
            .addRoleOption(option => option
                .setName('role')
                .setDescription('Role whose members get the tag')
                .setRequired(true)
            )
            .addStringOption(option => option
                .setName('tag')
                .setDescription('Text or emoji to show in front of their names, without brackets')
                .setMaxLength(MAX_TAG_LENGTH)
                .setRequired(true)
            )
        )
        .addSubcommand(subcommand => subcommand
            .setName('remove')
            .setDescription('Stop showing the tag of a role')
            .addRoleOption(option => option
                .setName('role')
                .setDescription('Role whose tag should be removed')
                .setRequired(true)
            )
        )
        .addSubcommand(subcommand => subcommand
            .setName('list')
            .setDescription('Show which roles have a tag')
        ),
    async execute(interaction) {
        await interaction.deferReply({ ephemeral: true });

        const subcommand = interaction.options.getSubcommand();
        if (subcommand === 'list') return listTags(interaction);

        if (!await canEditTags(interaction.user.id)) {
            return interaction.editReply(messages.permissionDenied);
        }

        const role = interaction.options.getRole('role');
        const filter = { guildId: interaction.guildId, roleId: role.id };
        let result;

        if (subcommand === 'add') {
            const tag = interaction.options.getString('tag').replace(/[【】]/g, '').replace(/\s+/g, ' ').trim();
            if (!tag) return interaction.editReply('The tag can\'t be empty.');
            if (role.id === interaction.guildId) return interaction.editReply('Pick a role other than @everyone.');

            if (await RankTags.findOne(filter)) {
                await RankTags.updateOne(filter, { tag });
            } else {
                await RankTags.insertMany({ ...filter, tag });
            }
            result = `Members with <@&${role.id}> now get the tag ${formatTag(tag)}.`;
        } else {
            const { affectedRows } = await RankTags.deleteOne(filter);
            if (!affectedRows) return interaction.editReply(`<@&${role.id}> has no tag.`);
            result = `Removed the tag of <@&${role.id}>.`;
        }

        if (!canSeeMembers(interaction.client)) {
            return interaction.editReply(`${result}\nNicknames won't change yet: turn on **Server Members Intent** for the bot in the Discord Developer Portal and restart it.`);
        }

        await interaction.editReply(`${result} Updating nicknames…`);
        const failed = await syncGuild(interaction.guild);
        if (!failed.length) return interaction.editReply(`${result} All nicknames are up to date.`);

        const names = failed.slice(0, MAX_NAMES_SHOWN).map(member => `<@${member.id}>`).join(', ');
        const more = failed.length > MAX_NAMES_SHOWN ? ` and ${failed.length - MAX_NAMES_SHOWN} more` : '';
        return interaction.editReply(`${result}\nI couldn't rename ${names}${more}. I need the **Manage Nicknames** permission and a role above theirs, and I can never rename the server owner.`);
    },
};
