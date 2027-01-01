// Live reference runner: deliberately calls the pinned production npm package.
// Output is a stable JSON array. No expected answers are synthesized here.
import { readFileSync } from "node:fs";
import { Command, CommanderError } from "commander";

const { profiles, cases } = JSON.parse(
  readFileSync(new URL("cases.json", import.meta.url), "utf8")
);

function path(command) {
  const names = [];
  for (let cur = command; cur; cur = cur.parent) names.unshift(cur.name());
  return names;
}

function snapshot(command) {
  const optionsByCommand = {};
  for (let cur = command; cur; cur = cur.parent) {
    optionsByCommand[path(cur).join(" ")] = cur.opts();
  }
  return {
    commandPath: path(command),
    options: command.opts(),
    globalOptions: command.optsWithGlobals(),
    optionsByCommand,
    arguments: command.args,
    processedArguments: command.processedArgs,
  };
}

function configure(command, profile, capture) {
  command.description(profile.description ?? "")
    .exitOverride()
    .showSuggestionAfterError(false)
    .configureOutput({
      writeOut: (text) => { capture.help += text; },
      writeErr: (text) => { capture.help += text; },
    });
  for (const option of profile.options ?? []) {
    const args = [option.flags, option.description ?? ""];
    if (Object.hasOwn(option, "default")) args.push(option.default);
    command[option.required ? "requiredOption" : "option"](...args);
  }
  for (const argument of profile.arguments ?? []) {
    const args = [argument.spec, argument.description ?? ""];
    if (Object.hasOwn(argument, "default")) args.push(argument.default);
    command.argument(...args);
  }
  for (const child of profile.commands ?? []) {
    configure(command.command(child.name), child, capture);
  }
  if (profile.action || !(profile.commands ?? []).length) {
    command.action(() => { capture.result = snapshot(command); });
  }
  return command;
}

const output = cases.map(({ id, group, profile, argv }) => {
  const capture = { result: null, help: "" };
  const command = configure(new Command(profiles[profile].name), profiles[profile], capture);
  try {
    command.parse(argv, { from: "user" });
    if (!capture.result) throw new Error(`No command selected for ${id}`);
    return { id, group, result: capture.result };
  } catch (error) {
    if (!(error instanceof CommanderError)) throw error;
    const details = { code: error.code, message: error.message };
    if (error.code === "commander.helpDisplayed" || error.code === "commander.help") {
      details.output = capture.help;
    }
    return { id, group, error: details };
  }
});
process.stdout.write(JSON.stringify(output, null, 2) + "\n");
