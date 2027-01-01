package chalk

// ModifierNames returns a fresh slice of the modifier names used by Chalk.
func ModifierNames() []string {
	return []string{"reset", "bold", "dim", "italic", "underline", "overline", "inverse", "hidden", "strikethrough"}
}

// ForegroundColorNames returns a fresh slice of the named foreground styles.
func ForegroundColorNames() []string {
	return []string{"black", "red", "green", "yellow", "blue", "magenta", "cyan", "white", "blackBright", "gray", "grey", "redBright", "greenBright", "yellowBright", "blueBright", "magentaBright", "cyanBright", "whiteBright"}
}

// BackgroundColorNames returns a fresh slice of the named background styles.
func BackgroundColorNames() []string {
	return []string{"bgBlack", "bgRed", "bgGreen", "bgYellow", "bgBlue", "bgMagenta", "bgCyan", "bgWhite", "bgBlackBright", "bgGray", "bgGrey", "bgRedBright", "bgGreenBright", "bgYellowBright", "bgBlueBright", "bgMagentaBright", "bgCyanBright", "bgWhiteBright"}
}

// ColorNames returns the foreground and background styles, in upstream order.
func ColorNames() []string {
	return append(ForegroundColorNames(), BackgroundColorNames()...)
}
