import { EmbedBuilder, SlashCommandBuilder } from "discord.js";
import type { BotModule, SlashCommand } from "../../core/types.js";
import { ensureUser } from "../../core/user-service.js";

const QUESTIONS = [
  {q:"Which country won the 2022 FIFA World Cup?",a:"argentina",hint:"South American champions"},
  {q:"How many players does one football team have on the pitch at kickoff?",a:"11",hint:"A full starting side"},
  {q:"Which country hosted the 2014 FIFA World Cup?",a:"brazil",hint:"Five time champions"},
  {q:"What is awarded when a defender commits a direct-free-kick foul in their own penalty area?",a:"penalty",hint:"A spot kick"},
  {q:"Which position usually wears gloves and protects the goal?",a:"goalkeeper",hint:"GK"},
];
const RPS = ["rock","paper","scissors"] as const;
const command: SlashCommand = {
  name:"minigame", description:"Play a quick football quiz, higher/lower, or Rock Paper Scissors for Coins", moduleId:"minigames",
  toJSON(){return new SlashCommandBuilder().setName(this.name).setDescription(this.description)
    .addSubcommand(s=>s.setName("trivia").setDescription("Answer a quick football question for 40 Coins"))
    .addSubcommand(s=>s.setName("higher-lower").setDescription("Guess whether the next rating is higher or lower")
      .addStringOption(o=>o.setName("guess").setDescription("Your guess").addChoices({name:"Higher",value:"higher"},{name:"Lower",value:"lower"}).setRequired(true)))
    .addSubcommand(s=>s.setName("rps").setDescription("Play Rock Paper Scissors for 25 Coins")
      .addStringOption(o=>o.setName("pick").setDescription("Your move").addChoices({name:"Rock",value:"rock"},{name:"Paper",value:"paper"},{name:"Scissors",value:"scissors"}).setRequired(true))).toJSON();},
  async execute(interaction,ctx){
    const user=await ensureUser(ctx.prisma,interaction.user.id,interaction.user.username);
    const sub=interaction.options.getSubcommand();
    if(sub==="trivia"){
      const q=QUESTIONS[Math.floor(Math.random()*QUESTIONS.length)]!;
      await interaction.reply({embeds:[new EmbedBuilder().setColor(0x22c55e).setTitle("⚽ Quick Trivia").setDescription(`**${q.q}**\n\nReply in this channel within 30 seconds. Hint: *${q.hint}*`).setFooter({text:"First correct answer earns 40 Coins"})]});
      const channel=interaction.channel;
      if(!channel?.isTextBased()||!('awaitMessages' in channel)) return;
      try {
        const collected=await channel.awaitMessages({filter:m=>!m.author.bot&&m.content.trim().toLowerCase()===q.a,time:30_000,max:1});
        const winner=collected.first(); if(!winner)return;
        const winnerUser=await ensureUser(ctx.prisma,winner.author.id,winner.author.username);
        await ctx.prisma.user.update({where:{id:winnerUser.id},data:{coins:{increment:40}}});
        await channel.send(`✅ ${winner.author} got it: **${q.a}**! +40 Coins.`);
      } catch { /* The question simply expires if collection is unavailable. */ }
      return;
    }
    if(sub==="higher-lower"){
      const a=60+Math.floor(Math.random()*40), b=60+Math.floor(Math.random()*40), guess=interaction.options.getString("guess",true);
      const won=(guess==="higher"&&b>a)||(guess==="lower"&&b<a);
      if(won) await ctx.prisma.user.update({where:{id:user.id},data:{coins:{increment:20}}});
      await interaction.reply(`📊 First rating: **${a}** → Next rating: **${b}**. You guessed **${guess}** — ${a===b?"draw, no Coins":won?"correct! +20 Coins":"not this time"}.`); return;
    }
    const pick=interaction.options.getString("pick",true) as typeof RPS[number], bot=RPS[Math.floor(Math.random()*3)]!;
    const won=pick!==bot&&((pick==="rock"&&bot==="scissors")||(pick==="paper"&&bot==="rock")||(pick==="scissors"&&bot==="paper"));
    if(won) await ctx.prisma.user.update({where:{id:user.id},data:{coins:{increment:25}}});
    await interaction.reply(`✊ You picked **${pick}**; I picked **${bot}**. ${pick===bot?"Draw!":won?"You win +25 Coins!":"I win this round."}`);
  },
};
export const minigamesModule:BotModule={id:"minigames",name:"🎮 Mini-Games",description:"Quick football quiz and social games with Coin rewards",commands:[command]};
