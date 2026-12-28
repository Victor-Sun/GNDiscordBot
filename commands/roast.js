const { SlashCommandBuilder } = require('discord.js');
const OpenAI = require('openai');
const BotSettings = require('../models/BotSettings');
const config = require('../config.js');
const { buildRoastPrompt, rememberRoast } = require('../helpers/roastPrompt');
const { messages, commandName } = require('../strings');

const MODEL = 'gpt-5.6-luna';
const DISCORD_MESSAGE_LIMIT = 2000;

module.exports = {
    data: new SlashCommandBuilder()
        .setName('roast')
        .setDescription('Roast someone with AI')
        .addUserOption(option => option
            .setName('user')
            .setDescription('Who to roast')
            .setRequired(true)
        )
        .addStringOption(option => option
            .setName('topic')
            .setDescription('Topic for the roast, random if left empty, e.g. "always dies first"')
            .setMaxLength(300)
            .setRequired(false)
        ),
    async execute(interaction) {
        if (!config.OPENAI_API_KEY) {
            return interaction.reply({
                content: 'AI is not configured. Add OPENAI_API_KEY to your environment.',
                ephemeral: true,
            });
        }

        const setting = await BotSettings.findOne({ name: commandName.roast });
        if (setting && !setting.value) {
            return interaction.reply({ content: messages.commandDisabled, ephemeral: true });
        }

        const victim = interaction.options.getUser('user');
        const name = interaction.options.getMember('user')?.displayName ?? victim.displayName;
        const topic = interaction.options.getString('topic');
        // Direct messages have no server
        const serverId = interaction.guildId ?? interaction.channelId;

        await interaction.deferReply();

        try {
            const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
            const response = await openai.responses.create({
                model: MODEL,
                ...buildRoastPrompt({ name, topic, serverId }),
                max_output_tokens: 5000,
            });
            const roast = response.output_text;

            if (!roast) {
                return interaction.editReply(`The AI had nothing to say about ${victim}.`);
            }

            rememberRoast(serverId, roast);
            await interaction.editReply({
                content: `${victim} ${roast}`.slice(0, DISCORD_MESSAGE_LIMIT),
                // Keeps an @everyone in the AI's text from pinging the server
                allowedMentions: { users: [victim.id] },
            });
        } catch (err) {
            console.error('roast command failed:', err);
            await interaction.editReply('Something went wrong talking to the AI.');
        }
    },
};
