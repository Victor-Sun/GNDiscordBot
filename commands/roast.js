const { SlashCommandBuilder } = require('discord.js');
const OpenAI = require('openai');
const BotSettings = require('../models/BotSettings');
const config = require('../config.js');
const { createCooldown } = require('../helpers/cooldown');
const { messages, commandName } = require('../strings');

const MODEL = 'gpt-5.6-luna';
const DISCORD_MESSAGE_LIMIT = 2000;
const INSTRUCTIONS = [
    'You write roasts for a Discord server of friends who enjoy roasting each other.',
    'Write one funny, savage but playful roast of the named person, in at most three sentences.',
    'If details about them are given, build the roast around those. Otherwise riff on their name or on Discord and gaming habits.',
    'Never joke about race, ethnicity, religion, gender, sexuality, disability, or self-harm.',
    'Reply with only the roast.',
].join(' ');

// Per user, because every roast is a paid AI request
const startCooldown = createCooldown(15 * 1000);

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
            .setName('about')
            .setDescription('Something to roast them about, e.g. "always dies first"')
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

        const secondsLeft = startCooldown(interaction.user.id);
        if (secondsLeft) {
            return interaction.reply({
                content: `Let the last one sink in. Try again in ${secondsLeft}s.`,
                ephemeral: true,
            });
        }

        const victim = interaction.options.getUser('user');
        const name = interaction.options.getMember('user')?.displayName ?? victim.displayName;
        const about = interaction.options.getString('about');

        await interaction.deferReply();

        try {
            const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });
            const response = await openai.responses.create({
                model: MODEL,
                instructions: INSTRUCTIONS,
                input: about ? `Name: ${name}\nDetails: ${about}` : `Name: ${name}`,
                max_output_tokens: 5000,
            });
            const roast = response.output_text;

            if (!roast) {
                return interaction.editReply(`The AI had nothing to say about ${victim}.`);
            }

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
