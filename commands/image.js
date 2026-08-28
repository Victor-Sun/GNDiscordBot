const { SlashCommandBuilder, AttachmentBuilder } = require('discord.js');
const { OpenAI, toFile } = require('openai');
const config = require('../config.js');

const MODEL = 'gpt-image-1';
const IMAGE_SIZE = '1024x1024';
const IMAGE_OPTION_NAMES = ['image', 'image2', 'image3', 'image4'];

async function fetchImageAsFile(url, filename) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`Failed to fetch image (${response.status})`);
    }

    const contentType = response.headers.get('content-type') || 'image/png';
    const extension = contentType.includes('jpeg') || contentType.includes('jpg')
        ? 'jpg'
        : contentType.includes('webp')
            ? 'webp'
            : 'png';
    const buffer = Buffer.from(await response.arrayBuffer());
    const name = filename || `image.${extension}`;

    return toFile(buffer, name, { type: contentType });
}

function getGeneratedImageBuffer(imageData) {
    if (imageData.b64_json) {
        return Buffer.from(imageData.b64_json, 'base64');
    }

    throw new Error('Image API did not return image data');
}

function getImageAttachments(interaction) {
    return IMAGE_OPTION_NAMES
        .map(name => interaction.options.getAttachment(name))
        .filter(Boolean);
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('image')
        .setDescription('Generate or edit an image with AI')
        .addStringOption(option =>
            option
                .setName('prompt')
                .setDescription('Describe the image to generate or how to edit an image')
                .setRequired(false))
        .addAttachmentOption(option =>
            option
                .setName('image')
                .setDescription('Image to edit')
                .setRequired(false))
        .addAttachmentOption(option =>
            option
                .setName('image2')
                .setDescription('Additional image to edit')
                .setRequired(false))
        .addAttachmentOption(option =>
            option
                .setName('image3')
                .setDescription('Additional image to edit')
                .setRequired(false))
        .addAttachmentOption(option =>
            option
                .setName('image4')
                .setDescription('Additional image to edit')
                .setRequired(false)),
    async execute(interaction) {
        if (!config.OPENAI_API_KEY) {
            return interaction.reply({
                content: 'AI is not configured. Add OPENAI_API_KEY to your environment.',
                ephemeral: true,
            });
        }

        const prompt = interaction.options.getString('prompt');
        const imageAttachments = getImageAttachments(interaction);

        if (!prompt && imageAttachments.length === 0) {
            return interaction.reply({
                content: 'Provide a prompt, an image attachment, or both.',
                ephemeral: true,
            });
        }

        if (imageAttachments.length > 0 && !prompt) {
            return interaction.reply({
                content: 'When using an image, also provide a prompt describing how to edit it.',
                ephemeral: true,
            });
        }

        const nonImage = imageAttachments.find(
            attachment => !attachment.contentType?.startsWith('image/')
        );

        if (nonImage) {
            return interaction.reply({
                content: `\`${nonImage.name}\` is not an image file.`,
                ephemeral: true,
            });
        }

        const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });

        await interaction.deferReply();

        try {
            let response;

            if (imageAttachments.length > 0) {
                const imageFiles = await Promise.all(
                    imageAttachments.map(attachment =>
                        fetchImageAsFile(attachment.url, attachment.name)
                    )
                );

                response = await openai.images.edit({
                    model: MODEL,
                    image: imageFiles.length === 1 ? imageFiles[0] : imageFiles,
                    prompt,
                    size: IMAGE_SIZE,
                    n: 1,
                });
            } else {
                response = await openai.images.generate({
                    model: MODEL,
                    prompt,
                    size: IMAGE_SIZE,
                    n: 1,
                });
            }

            const generatedImage = response.data?.[0];

            if (!generatedImage) {
                return interaction.editReply('The AI returned an empty response.');
            }

            const imageBuffer = getGeneratedImageBuffer(generatedImage);
            const attachment = new AttachmentBuilder(imageBuffer, { name: 'generated.png' });
            const content = imageAttachments.length > 0
                ? `Prompt: ${prompt}\nSource: ${imageAttachments.map(file => file.name).join(', ')}`
                : `Prompt: ${prompt}`;

            await interaction.editReply({
                content,
                files: [attachment],
            });
        } catch (err) {
            console.error('image command failed:', err);
            await interaction.editReply('Something went wrong generating the image.');
        }
    },
};
