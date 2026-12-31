import 'dotenv/config';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';

const TOKEN = process.env.DISCORD_TOKEN?.trim() ?? '';
const CLIENT_ID = process.env.DISCORD_CLIENT_ID?.trim() ?? '';
const GUILD_ID = process.env.DISCORD_GUILD_ID?.trim() ?? '';
const WELCOME_CHANNEL_ID = process.env.WELCOME_CHANNEL_ID?.trim() ?? '';
const MEMBER_ROLE_ID = process.env.MEMBER_ROLE_ID?.trim() ?? '';
const DATUM_APP_URL =
  process.env.DATUM_APP_URL?.trim() ||
  'https://ais-pre-wquaimqehjqe7xjycjks5t-967207986829.us-east1.run.app';

// Monochrome Editorial + restrained amber palette matching Datum
const COLOR_INK = 0xf2f2f0;
const COLOR_AMBER = 0xe5a93c;
const COLOR_OK = 0x52d19a;
const COLOR_DARK = 0x18181d;

if (!TOKEN || !CLIENT_ID) {
  console.error(
    '[Datum Bot] Missing DISCORD_TOKEN or DISCORD_CLIENT_ID. Copy .env.example to .env and fill them in.'
  );
  process.exit(1);
}

const fmt = (n) => new Intl.NumberFormat('en-US').format(n);

const commands = [
  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Check Datum bot latency and uptime'),

  new SlashCommandBuilder()
    .setName('datum')
    .setDescription('Show Datum links and overview (Plan · Canary · Atlas)'),

  new SlashCommandBuilder()
    .setName('portal')
    .setDescription('Convert Overworld <-> Nether portal coordinates (Atlas)')
    .addStringOption((opt) =>
      opt
        .setName('from')
        .setDescription('Origin dimension')
        .setRequired(true)
        .addChoices(
          { name: 'Overworld -> Nether', value: 'overworld' },
          { name: 'Nether -> Overworld', value: 'nether' }
        )
    )
    .addIntegerOption((opt) =>
      opt.setName('x').setDescription('X coordinate').setRequired(true)
    )
    .addIntegerOption((opt) =>
      opt
        .setName('y')
        .setDescription('Y coordinate (optional, default 64)')
        .setRequired(false)
    )
    .addIntegerOption((opt) =>
      opt.setName('z').setDescription('Z coordinate').setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('shulkers')
    .setDescription('Calculate stacks, shulker boxes, and leftovers (Plan)')
    .addIntegerOption((opt) =>
      opt
        .setName('amount')
        .setDescription('Total item count')
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(100_000_000)
    )
    .addIntegerOption((opt) =>
      opt
        .setName('stack')
        .setDescription('Stack size (default 64)')
        .setRequired(false)
        .addChoices(
          { name: '64 (normal blocks/items)', value: 64 },
          { name: '16 (pearls, signs, eggs...)', value: 16 },
          { name: '1 (non-stackable)', value: 1 }
        )
    ),

  new SlashCommandBuilder()
    .setName('post')
    .setDescription('Post a clean formatted Datum card in the current channel (Admins only)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addStringOption((opt) =>
      opt
        .setName('card')
        .setDescription('Which Datum card to post')
        .setRequired(true)
        .addChoices(
          { name: 'Welcome (#welcome)', value: 'welcome' },
          { name: 'Rules (rules)', value: 'rules' },
          { name: 'Datum Guide (#datum-guide)', value: 'guide' },
          { name: 'Beta Testers (#beta-testers)', value: 'beta' }
        )
    ),
].map((c) => c.toJSON());

function buildAppButton(label = 'Open Datum') {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel(label)
      .setStyle(ButtonStyle.Link)
      .setURL(DATUM_APP_URL)
  );
}

function buildPresetEmbed(card) {
  switch (card) {
    case 'welcome':
      return {
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_INK)
            .setTitle('Welcome to Datum')
            .setDescription(
              [
                'Datum is a technical Minecraft suite built to plan builds, test farms, and organize server coordinates — all directly in your browser.',
                '',
                '• Start in **#rules** and check **#datum-guide** for a quick overview.',
                '• Hang out in **#general** or help test upcoming features in **#beta-testers**.',
                '• Everything runs locally in your browser; Google Drive backup is optional.',
              ].join('\n')
            )
            .setFooter({ text: 'Datum · Plan / Canary / Atlas' }),
        ],
        components: [buildAppButton()],
      };

    case 'rules':
      return {
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_DARK)
            .setTitle('Server Rules')
            .setDescription(
              [
                '**1. Respect everyone** — Keep discussions constructive and avoid harassment or drama.',
                '**2. No spam or self-promo** — Don’t flood channels or drop uninvited links.',
                '**3. Stay on topic** — Use **#beta-testers** for bug reports and feature testing, **#general** for everything else.',
                '**4. Credit creators** — When sharing `.litematic` files, FarmCards, or farm designs, credit the original author.',
              ].join('\n')
            )
            .setFooter({ text: 'Datum Community Guidelines' }),
        ],
      };

    case 'guide':
      return {
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_AMBER)
            .setTitle('Quick Guide — Datum')
            .addFields(
              {
                name: '01 · Plan',
                value:
                  'Drop a `.litematic`, `.schem`, or `.schematic` to get exact material lists, real stack sizes, shulker counts, raw recipe breakdowns, and FarmCard times.',
              },
              {
                name: '02 · Canary',
                value:
                  'Log test runs, edge cases, and regressions for your farms across Minecraft versions.',
              },
              {
                name: '03 · Atlas',
                value:
                  'Organize server coordinates, link Overworld & Nether portals, and explore approximate biome maps by seed.',
              }
            )
            .setFooter({ text: 'Tip: Try /portal and /shulkers right here in Discord.' }),
        ],
        components: [buildAppButton('Launch Datum')],
      };

    case 'beta':
    default:
      return {
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR_OK)
            .setTitle('Help Test Datum')
            .setDescription(
              [
                'Drop any bugs, broken schematics, or UI feedback here using this short format:',
                '',
                '• **Module:** Plan / Canary / Atlas',
                '• **Issue or idea:** *(short description)*',
                '• **File / browser (if relevant):** *(e.g. `.litematic` / Chrome)*',
              ].join('\n')
            )
            .setFooter({ text: 'Datum · Beta Program' }),
        ],
      };
  }
}

async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  if (GUILD_ID) {
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), {
      body: commands,
    });
    console.log(`[Datum Bot] Registered ${commands.length} guild commands in ${GUILD_ID}.`);
  } else {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
    console.log(`[Datum Bot] Registered ${commands.length} global commands.`);
  }
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
  ],
});

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`[Datum Bot] Logged in as ${readyClient.user.tag}`);
  readyClient.user.setActivity('Plan · Canary · Atlas');
  try {
    await registerCommands();
  } catch (err) {
    console.error('[Datum Bot] Failed to register commands:', err);
  }
});

client.on(Events.GuildMemberAdd, async (member) => {
  try {
    if (MEMBER_ROLE_ID) {
      const role = member.guild.roles.cache.get(MEMBER_ROLE_ID);
      if (role) await member.roles.add(role);
    }
  } catch (err) {
    console.warn(`[Datum Bot] Could not assign member role to ${member.user.tag}:`, err.message);
  }

  if (!WELCOME_CHANNEL_ID) return;
  try {
    const channel = member.guild.channels.cache.get(WELCOME_CHANNEL_ID);
    if (!channel || channel.type !== ChannelType.GuildText) return;

    const embed = new EmbedBuilder()
      .setColor(COLOR_INK)
      .setTitle(`Welcome, ${member.user.username}`)
      .setDescription(
        'Check **#rules** and **#datum-guide** to get started, or use `/portal` and `/shulkers` anytime.'
      )
      .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
      .setFooter({ text: `Datum · Member #${member.guild.memberCount}` });

    await channel.send({ embeds: [embed], components: [buildAppButton()] });
  } catch (err) {
    console.warn(`[Datum Bot] Could not send welcome message:`, err.message);
  }
});

// Friendly helper when someone uploads a schematic file directly in chat
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;
  if (message.attachments.size === 0) return;

  const schematic = message.attachments.find((att) => {
    const name = (att.name || '').toLowerCase();
    return (
      name.endsWith('.litematic') ||
      name.endsWith('.schem') ||
      name.endsWith('.schematic')
    );
  });
  if (!schematic) return;

  const sizeKb = Math.max(1, Math.round((schematic.size || 0) / 1024));
  const embed = new EmbedBuilder()
    .setColor(COLOR_AMBER)
    .setTitle('Schematic detected')
    .setDescription(
      `\`${schematic.name}\` (${fmt(sizeKb)} KB)\nOpen it in **Datum · Plan** to view materials, shulkers, raw recipes, and the 3D preview.`
    )
    .setFooter({ text: 'Runs locally in your browser' });

  try {
    await message.reply({
      embeds: [embed],
      components: [buildAppButton('Open in Datum')],
      allowedMentions: { repliedUser: false },
    });
  } catch (err) {
    console.warn('[Datum Bot] Could not reply to schematic attachment:', err.message);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  try {
    if (interaction.commandName === 'ping') {
      const wsPing = Math.round(client.ws.ping);
      const uptimeMin = Math.floor((client.uptime ?? 0) / 60_000);
      const embed = new EmbedBuilder()
        .setColor(COLOR_OK)
        .setTitle('Datum Bot Online')
        .addFields(
          { name: 'Gateway Ping', value: `${wsPing} ms`, inline: true },
          { name: 'Uptime', value: `${uptimeMin} min`, inline: true }
        );
      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (interaction.commandName === 'datum') {
      await interaction.reply(buildPresetEmbed('guide'));
      return;
    }

    if (interaction.commandName === 'portal') {
      const from = interaction.options.getString('from', true);
      const x = interaction.options.getInteger('x', true);
      const yInput = interaction.options.getInteger('y', false);
      const y = yInput === null ? 64 : Math.max(-64, Math.min(319, yInput));
      const z = interaction.options.getInteger('z', true);

      const isToNether = from === 'overworld';
      const tx = isToNether ? Math.floor(x / 8) : x * 8;
      const tz = isToNether ? Math.floor(z / 8) : z * 8;
      const ty = isToNether ? Math.max(8, Math.min(120, y)) : Math.max(-64, Math.min(319, y));
      const originLabel = isToNether ? 'Overworld' : 'Nether';
      const targetLabel = isToNether ? 'Nether' : 'Overworld';

      const embed = new EmbedBuilder()
        .setColor(COLOR_AMBER)
        .setTitle(`Portal Link · ${originLabel} → ${targetLabel}`)
        .addFields(
          { name: originLabel, value: `\`X ${x}  Y ${y}  Z ${z}\``, inline: true },
          { name: targetLabel, value: `\`X ${tx}  Y ${ty}  Z ${tz}\``, inline: true }
        )
        .setFooter({ text: 'Datum · Atlas (ideal coordinates)' });

      await interaction.reply({ embeds: [embed] });
      return;
    }

    if (interaction.commandName === 'shulkers') {
      const amount = interaction.options.getInteger('amount', true);
      const stackSize = interaction.options.getInteger('stack', false) ?? 64;
      const itemsPerShulker = stackSize * 27;

      const fullShulkers = Math.floor(amount / itemsPerShulker);
      const remAfterShulkers = amount % itemsPerShulker;
      const stacks = Math.floor(remAfterShulkers / stackSize);
      const singles = remAfterShulkers % stackSize;
      const totalStacks = Math.ceil(amount / stackSize);
      const totalBoxes = Math.ceil(amount / itemsPerShulker);

      const parts = [];
      if (fullShulkers > 0) {
        parts.push(`${fmt(fullShulkers)} ${fullShulkers === 1 ? 'shulker' : 'shulkers'}`);
      }
      if (stacks > 0) {
        parts.push(`${fmt(stacks)} ${stacks === 1 ? 'stack' : 'stacks'}`);
      }
      if (singles > 0 || parts.length === 0) {
        parts.push(`${fmt(singles)} ${singles === 1 ? 'item' : 'items'}`);
      }

      const embed = new EmbedBuilder()
        .setColor(COLOR_INK)
        .setTitle(`Shulker Calculator · ${fmt(amount)} items`)
        .setDescription(`**Breakdown:** ${parts.join(' + ')}`)
        .addFields(
          { name: 'Stack Size', value: `${stackSize}`, inline: true },
          { name: 'Total Stacks', value: `${fmt(totalStacks)}`, inline: true },
          { name: 'Boxes Needed', value: `${fmt(totalBoxes)}`, inline: true }
        )
        .setFooter({ text: 'Datum · Plan' });

      await interaction.reply({ embeds: [embed] });
      return;
    }

    if (interaction.commandName === 'post') {
      const card = interaction.options.getString('card', true);
      const payload = buildPresetEmbed(card);
      await interaction.channel?.send(payload);
      await interaction.reply({
        content: `Posted **${card}** card in this channel.`,
        ephemeral: true,
      });
      return;
    }
  } catch (err) {
    console.error(`[Datum Bot] Error handling /${interaction.commandName}:`, err);
    const msg = {
      content: 'Something went wrong while running that command.',
      ephemeral: true,
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(msg).catch(() => {});
    } else {
      await interaction.reply(msg).catch(() => {});
    }
  }
});

client.login(TOKEN).catch((err) => {
  console.error('[Datum Bot] Login failed:', err.message);
  process.exit(1);
});
