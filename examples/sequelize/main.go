package main

import (
	"context"
	"fmt"
	"github.com/malcolmston/sequelize"
	_ "modernc.org/sqlite"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}
func main() {
	db, err := sequelize.New("sqlite", "file::memory:?cache=shared")
	check(err)
	defer db.Close()
	db.Define("User", sequelize.Attributes{"name": {Type: sequelize.STRING(64)}})
	check(db.Sync(context.Background()))
	fmt.Println("In-memory schema synchronized")
}
