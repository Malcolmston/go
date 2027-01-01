// Complete main.go examples checked against the pinned modules in examples/.
export const quickStarts: Record<string, string> = {
  express: String.raw`package main

import (
	"log"

	"github.com/malcolmston/express"
)

func main() {
	app := express.New()
	app.Get("/users/:id", func(req *express.Request, res *express.Response, _ express.Next) {
		res.JSON(map[string]string{"id": req.Params("id")})
	})

	log.Println("Open http://127.0.0.1:3000/users/42")
	log.Fatal(app.Listen("127.0.0.1:3000"))
}`,

  passport: String.raw`package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"

	"github.com/malcolmston/passport"
	"github.com/malcolmston/passport/strategies/local"
)

func main() {
	auth := passport.New()
	auth.Use(local.New(func(name, password string) (any, error) {
		// Demo only. Use your account store in a real app.
		if name == "alice" && password == "demo" {
			return "Alice", nil
		}
		return nil, local.ErrInvalidCredentials
	}))

	handler := auth.AuthenticateCallback("local",
		func(w http.ResponseWriter, r *http.Request, err error, user, info any) {
			if err != nil || user == nil {
				http.Error(w, "Login failed", http.StatusUnauthorized)
				return
			}
			fmt.Fprint(w, user)
		})

	form := strings.NewReader("username=alice&password=demo")
	req := httptest.NewRequest(http.MethodPost, "/login", form)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	fmt.Println(res.Code, res.Body.String())
}`,

  socketio: String.raw`package main

import (
	"log"
	"net/http"

	"github.com/malcolmston/socketio"
)

func main() {
	io := socketio.New()
	io.OnConnection(func(s *socketio.Socket) {
		s.Join("general")
		s.On("chat", func(args []any) []any {
			io.To("general").Emit("chat", args...)
			return nil
		})
	})

	mux := http.NewServeMux()
	mux.Handle(socketio.DefaultPath, io)
	log.Fatal(http.ListenAndServe("127.0.0.1:3000", mux))
}`,

  chalk: String.raw`package main

import (
	"fmt"

	"github.com/malcolmston/chalk"
)

func main() {
	fmt.Println(chalk.New().Red().Bold().Sprint("error!"))
	fmt.Println(chalk.Green("ok"))
	fmt.Println(chalk.New().Hex("#ff8800").Underline().Sprint("orange"))
}`,

  morgan: String.raw`package main

import (
	"fmt"
	"log"
	"net/http"

	"github.com/malcolmston/morgan"
)

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "Hello!")
	})

	handler := morgan.New(mux, morgan.Dev, morgan.Config{})
	log.Fatal(http.ListenAndServe("127.0.0.1:8080", handler))
}`,

  fastmcp: `package main

import (
	"context"
	"log"

	"github.com/malcolmston/fastmcp"
)

type AddArgs struct {
	A int \`json:"a"\`
	B int \`json:"b"\`
}

func main() {
	server := fastmcp.New("demo", fastmcp.WithVersion("1.0.0"))
	server.Tool("add", "Add two integers",
		func(_ context.Context, args AddArgs) (any, error) {
			return args.A + args.B, nil
		})

	if err := server.Run(context.Background()); err != nil {
		log.Fatal(err)
	}
}`,

  streamlit: String.raw`package main

import (
	"log"

	"github.com/malcolmston/streamlit/st"
)

func app(s *st.Session) {
	s.Title("Hello, Streamlit")
	n := s.Slider("Number", 0, 100, 50, 1)
	s.Write(n)
	if s.Button("Go") {
		s.Write("Clicked!")
	}
}

func main() {
	log.Fatal(st.Run(app, "127.0.0.1:8501"))
}`,

  algebra: String.raw`package main

import (
	"fmt"

	"github.com/malcolmston/algebra"
)

func main() {
	x := algebra.Sym("x")
	polynomial := algebra.MustParse("x^2 + 2*x + 1")
	derivative := algebra.Diff(polynomial, x)

	fmt.Println(algebra.Simplify(derivative))
}`,

  opencv: String.raw`package main

import (
	"log"

	cv "github.com/malcolmston/opencv"
)

func main() {
	img, err := cv.ImRead("in.png")
	if err != nil {
		log.Fatal(err)
	}

	gray := cv.CvtColor(img, cv.ColorRGB2Gray)
	blurred := cv.GaussianBlur(gray, 5, 1.4)
	edges := cv.Canny(blurred, 50, 150)
	if err := cv.ImWrite("edges.png", edges); err != nil {
		log.Fatal(err)
	}
}`,

  oban: String.raw`package main

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/malcolmston/oban"
)

func main() {
	ctx := context.Background()
	engine, err := oban.New(oban.Config{
		Store:  oban.NewInMemoryStore(),
		Queues: map[string]int{"mailers": 1},
	})
	if err != nil {
		log.Fatal(err)
	}

	done := make(chan string, 1)
	engine.RegisterFunc("welcome", func(_ context.Context, job *oban.Job) error {
		var args struct{ Name string }
		if err := job.UnmarshalArgs(&args); err != nil {
			return err
		}
		done <- args.Name
		return nil
	})

	job, err := oban.NewJob("welcome", map[string]string{"name": "Ada"},
		oban.WithQueue("mailers"), oban.WithMaxAttempts(5))
	if err != nil {
		log.Fatal(err)
	}
	if _, _, err := engine.Enqueue(ctx, job); err != nil {
		log.Fatal(err)
	}
	if err := engine.Start(ctx); err != nil {
		log.Fatal(err)
	}

	select {
	case name := <-done:
		fmt.Println("Welcome,", name)
	case <-time.After(5 * time.Second):
		log.Print("Timed out waiting for the worker")
	}
	if err := engine.Stop(ctx); err != nil {
		log.Fatal(err)
	}
}`,

  gltf: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/gltf"
)

func main() {
	doc, err := gltf.OpenGLB("model.glb")
	if err != nil {
		log.Fatal(err)
	}
	if len(doc.Meshes) == 0 || len(doc.Meshes[0].Primitives) == 0 {
		log.Fatal("No mesh primitive found")
	}

	primitive := doc.Meshes[0].Primitives[0]
	position, ok := primitive.Attributes["POSITION"]
	if !ok {
		log.Fatal("Missing POSITION attribute")
	}
	vertices, err := doc.DecodeAccessorVec3(position)
	if err != nil {
		log.Fatal(err)
	}
	indices, err := doc.DecodeIndices(&primitive)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(len(vertices), "vertices,", len(indices), "indices")
}`,

  sled: String.raw`package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"

	"github.com/malcolmston/sled"
)

func demo(path string) error {
	db, err := sled.Open(path)
	if err != nil {
		return err
	}
	defer db.Close()

	key := []byte("greeting")
	if err := db.Set(key, []byte("hello")); err != nil {
		return err
	}
	value, ok, err := db.Get(key)
	if err != nil {
		return err
	}
	if ok {
		fmt.Println(string(value))
	}
	return db.Delete(key)
}

func main() {
	dir, err := os.MkdirTemp("", "sled-demo-")
	if err != nil {
		log.Fatal(err)
	}
	defer os.RemoveAll(dir)

	if err := demo(filepath.Join(dir, "data.sled")); err != nil {
		log.Print(err)
	}
}`,

  migrate: String.raw`package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"

	"github.com/malcolmston/migrate"
	_ "modernc.org/sqlite"
)

func main() {
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)

	schema := migrate.NewSchema(migrate.SQLite)
	mg := migrate.New(db)
	err = mg.Register(migrate.Migration{
		Version: 20240101,
		Name:    "create_users",
		UpSQL: schema.CreateTable("users", func(t *migrate.Table) {
			t.String("email", migrate.NotNull(), migrate.Unique())
			t.Timestamps()
		}),
		DownSQL: schema.DropTable("users"),
	})
	if err != nil {
		log.Fatal(err)
	}
	if err := mg.Migrate(context.Background()); err != nil {
		log.Fatal(err)
	}
	fmt.Println("Created users table")
}`,

  lucene: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/lucene"
)

func main() {
	index := lucene.NewIndex(lucene.NewStandardAnalyzer())
	books := []lucene.Document{
		{ID: "book-1", Fields: map[string]string{"title": "Network Programming with Go"}},
		{ID: "book-2", Fields: map[string]string{"title": "Programming Rust"}},
	}
	for _, book := range books {
		if err := index.Add(book); err != nil {
			log.Fatal(err)
		}
	}

	results, err := index.SearchString("title:go", 10)
	if err != nil {
		log.Fatal(err)
	}
	for _, hit := range results.Hits {
		fmt.Printf("%s (score %.3f)\n", hit.ID, hit.Score)
	}
}`,

  quartz: String.raw`package main

import (
	"fmt"
	"log"
	"time"

	"github.com/malcolmston/quartz"
)

func main() {
	// Seconds, minutes, hours, day of month, month, day of week.
	schedule, err := quartz.ParseCron("0 0 10 * * *")
	if err != nil {
		log.Fatal(err)
	}

	t := time.Date(2026, time.January, 1, 9, 45, 0, 0, time.UTC)
	for range 3 {
		t = schedule.Next(t)
		fmt.Println(t.Format(time.RFC3339))
	}
}`,

  sqlite: String.raw`package main

import (
	"database/sql"
	"fmt"
	"log"

	_ "github.com/malcolmston/sqlite"
)

func main() {
	db, err := sql.Open("mstsqlite", ":memory:")
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)

	if _, err := db.Exec("CREATE TABLE fruit (name TEXT, qty INTEGER)"); err != nil {
		log.Fatal(err)
	}
	if _, err := db.Exec("INSERT INTO fruit VALUES (?, ?), (?, ?)", "apple", 3, "banana", 7); err != nil {
		log.Fatal(err)
	}

	var name string
	var quantity int
	row := db.QueryRow("SELECT name, qty FROM fruit WHERE qty >= ? ORDER BY qty DESC LIMIT 1", 5)
	if err := row.Scan(&name, &quantity); err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%s: %d\n", name, quantity)
}`,

  redis: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/redis"
)

func main() {
	store := redis.New()
	count, err := store.RPush("tasks", "draft", "review", "publish")
	if err != nil {
		log.Fatal(err)
	}

	tasks, err := store.LRange("tasks", 0, -1)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%d tasks: %v\n", count, tasks)
}`,

  prisma: `package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/prisma"
)

type User struct {
	ID    int64  \`prisma:"col=id,pk,auto"\`
	Name  string \`prisma:"col=name"\`
	Email string \`prisma:"col=email"\`
}

func main() {
	// Generating SQL alone does not need a database connection.
	client := prisma.NewClient(nil)
	if _, err := client.Register(User{}); err != nil {
		log.Fatal(err)
	}

	query, args, err := prisma.NewQuery[User](client).
		Where(prisma.StartsWith("email", "ada")).
		OrderBy("name", prisma.Asc).
		Take(10).
		FindManySQL()
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(query)
	fmt.Println(args)
}`,

  pandas: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/pandas"
)

func main() {
	sales, err := pandas.FromMap(map[string][]any{
		"city":  {"NYC", "LA", "NYC", "LA"},
		"sales": {100.0, 80.0, 120.0, 90.0},
	}, []string{"city", "sales"})
	if err != nil {
		log.Fatal(err)
	}

	cities, err := sales.GroupBy("city")
	if err != nil {
		log.Fatal(err)
	}
	means, err := cities.Mean("sales")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(means)
}`,

  numpy: String.raw`package main

import (
	"fmt"

	np "github.com/malcolmston/numpy"
)

func main() {
	values := np.Arange(0, 6, 1).Reshape(2, 3)
	offsets := np.FromSlice([]float64{10, 20, 30})

	fmt.Println("Adjusted:", values.Add(offsets).Data())
	fmt.Println("Column sums:", values.SumAxis(0, false).Data())

	mask := values.GreaterScalar(2)
	fmt.Println("Above 2:", values.MaskSelect(mask).Data())
}`,

  matplotlib: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/matplotlib"
)

func main() {
	figure := matplotlib.NewFigure(640, 480)
	axes := figure.AddAxes()
	x := []float64{0, 1, 2, 3}

	axes.Plot(x, []float64{0, 1, 4, 9}).
		SetLabel("x^2").
		SetMarker(matplotlib.MarkerCircle)
	axes.Plot(x, []float64{0, 2, 4, 6}).SetLabel("2x")
	axes.SetTitle("Two functions").SetXLabel("x").SetYLabel("y")
	axes.Legend().Grid(true)

	if err := figure.SavePNG("demo.png"); err != nil {
		log.Fatal(err)
	}
	if err := figure.SaveSVG("demo.svg"); err != nil {
		log.Fatal(err)
	}
	fmt.Println("Saved demo.png and demo.svg")
}`,

  pdfkit: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/pdfkit"
)

func main() {
	doc := pdfkit.New()
	page := doc.AddPage(pdfkit.A4)
	page.SetFont(pdfkit.Helvetica, 24)
	page.DrawText(72, 720, "Hello, PDF!")

	page.Rect(72, 600, 200, 80)
	page.Stroke()

	if err := doc.Save("hello.pdf"); err != nil {
		log.Fatal(err)
	}
	fmt.Println("Saved hello.pdf")
}`,

  sharp: String.raw`package main

import (
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"log"

	"github.com/malcolmston/sharp"
)

func main() {
	img := image.NewRGBA(image.Rect(0, 0, 320, 200))
	blue := image.NewUniform(color.RGBA{30, 80, 200, 255})
	gold := image.NewUniform(color.RGBA{250, 180, 40, 255})
	draw.Draw(img, img.Bounds(), blue, image.Point{}, draw.Src)
	draw.Draw(img, image.Rect(160, 0, 320, 200), gold, image.Point{}, draw.Src)

	err := sharp.New(img).
		ResizeTo(160, 100).
		Blur(3).
		ToFile("preview.jpg", sharp.FormatJPEG, 85)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("Saved preview.jpg")
}`,

  puppeteer: `package main

import (
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"

	"github.com/malcolmston/puppeteer"
)

func main() {
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, \`<title>Guide</title><a href="/docs">Read the docs</a>\`)
	}))
	defer site.Close()

	browser, err := puppeteer.Launch(nil)
	if err != nil {
		log.Fatal(err)
	}
	defer browser.Close()

	page := browser.NewPage()
	if _, err := page.Goto(site.URL); err != nil {
		log.Fatal(err)
	}
	fmt.Println(page.Title())

	links, err := page.QuerySelectorAll("a[href]")
	if err != nil {
		log.Fatal(err)
	}
	for _, link := range links {
		href, _ := link.Attr("href")
		fmt.Println(link.TextContent(), href)
	}
}`,

  liveview: `package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/liveview"
)

var template = liveview.MustParse(\`<p>Clicks: {{ count }}</p>\`)

type Counter struct{}

func (Counter) Mount(_ map[string]any, socket *liveview.Socket) error {
	socket.Assign("count", 0)
	return nil
}

func (Counter) HandleEvent(event string, _ map[string]any, socket *liveview.Socket) error {
	if event == "inc" {
		socket.Assign("count", socket.GetInt("count")+1)
	}
	return nil
}

func (Counter) Render(state map[string]any) *liveview.Rendered {
	return template.Render(state)
}

func main() {
	session := liveview.NewSession(Counter{})
	initial, err := session.Mount(nil)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(initial.HTML())

	if _, err := session.Event("inc", nil); err != nil {
		log.Fatal(err)
	}
	fmt.Println(session.Render().HTML())
}`,

  cheerio: `package main

import (
	"fmt"

	"github.com/malcolmston/cheerio"
)

func main() {
	doc := cheerio.Load(\`
  <ul id="fruit">
   <li>Apple</li>
   <li>Banana</li>
  </ul>
  <a href="/recipes">Recipes</a>
 \`)

	fruit := doc.Find("#fruit li")
	fmt.Println("Items:", fruit.Length())
	fmt.Println("First:", fruit.First().Text())

	if href, ok := doc.Find("a").Attr("href"); ok {
		fmt.Println("Recipes:", href)
	}
}`,

  handlebars: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/handlebars"
)

func main() {
	const template = "{{#each items}}{{@index}}. {{this}}\n{{/each}}"
	text, err := handlebars.Render(template, map[string]any{
		"items": []string{"flour", "water", "salt"},
	})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Print(text)
}`,

  axios: String.raw`package main

import (
	"fmt"
	"log"
	"net/url"

	"github.com/malcolmston/axios"
)

func main() {
	client := axios.New(axios.Config{BaseURL: "https://example.com"})
	uri, err := client.GetUri("/search", &axios.RequestConfig{
		Params: url.Values{"q": {"Go libraries"}},
	})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(uri)
}`,

  lodash: String.raw`package main

import (
	"fmt"

	lodash "github.com/malcolmston/lodash"
)

func main() {
	numbers := []int{1, 2, 3, 4, 5, 6}
	evens := lodash.Filter(numbers, func(n int) bool {
		return n%2 == 0
	})
	doubled := lodash.Map(evens, func(n int) int {
		return n * 2
	})
	fmt.Println(lodash.Sum(doubled))
}`,

  moment: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/moment"
)

func main() {
	start, err := moment.ParseFormat("14/07/2026 09:30", "DD/MM/YYYY HH:mm")
	if err != nil {
		log.Fatal(err)
	}
	end := start.Add(2, moment.Hour)
	fmt.Println(end.Format("MMMM D, YYYY [at] h:mm A"))
}`,

  jest: String.raw`package main

import (
	"fmt"

	"github.com/malcolmston/jest"
)

func main() {
	lookup, mock := jest.Fn1[int, string]("lookup")
	mock.Return("Ada")

	fmt.Println(lookup(7))
	fmt.Println(mock.CalledWith(7))
}`,

  jwt: String.raw`package main

import (
	"crypto/rand"
	"fmt"
	"log"
	"time"

	"github.com/malcolmston/jwt"
)

func main() {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		log.Fatal(err)
	}

	claims := jwt.RegisteredClaims{
		Subject:   "user-42",
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Minute)),
	}
	signed, err := jwt.Sign(claims, jwt.SigningMethodHS256, key)
	if err != nil {
		log.Fatal(err)
	}

	var verified jwt.RegisteredClaims
	_, err = jwt.ParseWithClaims(signed, &verified,
		func(*jwt.Token) (any, error) { return key, nil },
		jwt.WithValidMethods([]string{"HS256"}),
		jwt.WithExpirationRequired(),
	)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(verified.Subject)
}`,

  nodemailer: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/nodemailer"
)

func main() {
	message := nodemailer.New().
		SetFrom("ada@example.com").
		AddTo("grace@example.com").
		SetSubject("Meeting notes").
		SetText("The notes are ready.")

	mailer := nodemailer.NewTransporter(&nodemailer.MemoryTransport{})
	info, err := mailer.SendMail(message)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(info.Envelope.To)
}`,

  markdown: String.raw`package main

import (
	"fmt"

	"github.com/malcolmston/markdown"
)

func main() {
	source := "# Release notes\n\nA *faster* search."
	fmt.Print(markdown.Render(source))
}`,

  yaml: `package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/yaml"
)

func main() {
	source := []byte("name: api\\nport: 8080\\n")
	var service struct {
		Name string \`yaml:"name"\`
		Port int    \`yaml:"port"\`
	}
	if err := yaml.Unmarshal(source, &service); err != nil {
		log.Fatal(err)
	}
	fmt.Println(service.Name, service.Port)
}`,

  jose: String.raw`package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"fmt"
	"log"

	"github.com/malcolmston/jose"
)

func main() {
	publicKey, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		log.Fatal(err)
	}

	signed, err := jose.Sign([]byte("Hello, Go!"), privateKey,
		jose.SignOptions{Algorithm: jose.EdDSA})
	if err != nil {
		log.Fatal(err)
	}

	message, _, err := jose.VerifyWithOptions(signed, publicKey,
		jose.VerifyOptions{Algorithms: []string{jose.EdDSA}})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(string(message))
}`,

  rrule: String.raw`package main

import (
	"fmt"
	"log"
	"time"

	"github.com/malcolmston/rrule"
)

func main() {
	rule, err := rrule.New(rrule.Options{
		Freq:      rrule.Monthly,
		DTStart:   time.Date(2026, time.January, 1, 9, 0, 0, 0, time.UTC),
		ByWeekday: []rrule.Weekday{rrule.FR.Nth(-1)},
		Count:     4,
	})
	if err != nil {
		log.Fatal(err)
	}
	for _, date := range rule.All() {
		fmt.Println(date.Format(time.DateOnly))
	}
}`,

  jq: `package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/jq"
)

func main() {
	const users = \`[
        {"name": "Ada", "age": 36},
        {"name": "Bob", "age": 24}
    ]\`
	input, err := jq.Unmarshal([]byte(users))
	if err != nil {
		log.Fatal(err)
	}

	names, err := jq.Eval(".[] | select(.age > 30) | .name", input)
	if err != nil {
		log.Fatal(err)
	}
	for _, name := range names {
		fmt.Println(name)
	}
}`,

  sequelize: String.raw`package main

import (
	"context"
	"fmt"
	"log"

	"github.com/malcolmston/sequelize"
	_ "modernc.org/sqlite"
)

func main() {
	db, err := sequelize.New("sqlite", "file::memory:?cache=shared")
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	db.Define("User", sequelize.Attributes{
		"name": {Type: sequelize.STRING(64)},
	})
	if err := db.Sync(context.Background()); err != nil {
		log.Print(err)
		return
	}
	fmt.Println("User table ready")
}`,

  d3: String.raw`package main

import (
	"fmt"

	"github.com/malcolmston/d3/scale"
)

func main() {
	x := scale.NewLinear().SetDomain(0, 100).SetRange(0, 640)
	fmt.Println(x.Scale(50))
}`,

  react: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/react"
)

func Greeting(props react.Props) react.Node {
	return react.H("h1", nil, "Hello, "+props.String("name")+"!")
}

func main() {
	greeting := react.CreateElement(react.Component(Greeting), react.Props{"name": "Ada"})
	html, err := react.RenderToString(greeting)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(html)
}`,

  zod: String.raw`package main

import (
	"fmt"

	"github.com/malcolmston/zod"
)

func main() {
	schema := zod.Object(zod.Shape{
		"name": zod.String().Min(1),
	})

	result := schema.SafeParse(map[string]any{"name": "Ada"})
	if !result.Success {
		fmt.Println(result.Error)
		return
	}
	fmt.Println(result.Data)
}`,

  jsonpatch: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/jsonpatch"
)

func main() {
	original := map[string]any{"count": 1}
	patch := []jsonpatch.Operation{
		{Op: "replace", Path: "/count", Value: 2},
	}

	result, err := jsonpatch.ApplyPatch(original, patch)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("Original", original)
	fmt.Println("Updated", result.NewDocument)
}`,

  commander: String.raw`package main

import (
	"fmt"
	"log"
	"os"

	"github.com/malcolmston/commander"
)

func main() {
	program := commander.NewCommand("tool").
		Option("-v, --verbose", "Enable verbose output")

	result, err := program.Parse(os.Args[1:])
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(result.Opts())
}`,

  xmlparser: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/xmlparser"
)

func main() {
	parser := xmlparser.NewXMLParser()
	result, err := parser.Parse("<r><x>42</x></r>")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(result)
}`,

  decimal: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/decimal"
)

func main() {
	a, err := decimal.New("0.1")
	if err != nil {
		log.Fatal(err)
	}
	b, err := decimal.New("0.2")
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println(a.Plus(b))
}`,

  exceljs: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/exceljs"
)

func main() {
	book := exceljs.NewWorkbook()
	sheet, err := book.AddWorksheet("Sales")
	if err != nil {
		log.Fatal(err)
	}

	row, err := sheet.AddRow([]any{"Book", 3})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("Added row", row)
}`,

  networkx: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/networkx"
)

func main() {
	graph := networkx.NewGraph()
	graph.AddEdgesFrom([][2]string{{"a", "b"}, {"b", "c"}})

	path, err := networkx.ShortestPath(graph, "a", "c")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(path)
}`,

  graphql: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/graphql"
)

func main() {
	schema, err := graphql.BuildSchema("type Query { hello: String }")
	if err != nil {
		log.Fatal(err)
	}

	root := map[string]any{"hello": "world"}
	result := graphql.Execute(schema, "{ hello }", root)
	if len(result.Errors) > 0 {
		log.Fatal(result.Errors)
	}
	fmt.Println(result.Data)
}`,

  docx: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/docx"
)

func main() {
	doc := docx.NewDocument(docx.NewParagraph("Hello"))
	if err := doc.WriteFile("report.docx"); err != nil {
		log.Fatal(err)
	}
	fmt.Println("Saved report.docx")
}`,

  scipy: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/scipy"
)

func main() {
	normal := scipy.Normal{Scale: 1}
	probability, err := normal.CDF(1.96)
	if err != nil {
		log.Fatal(err)
	}

	area, err := scipy.Trapezoid([]float64{0, 1, 4}, nil, 1)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Probability %.3f\nArea %g\n", probability, area)
}`,

  sklearn: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/sklearn"
)

func main() {
	scaler := sklearn.NewStandardScaler(true, true)
	samples := [][]float64{{1}, {2}, {3}}

	scaled, err := scaler.FitTransform(samples)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(scaled)
}`,

  turf: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/turf"
)

func main() {
	a := turf.Position{0, 0}
	b := turf.Position{1, 0}

	km, err := turf.Distance(a, b, "kilometers")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%.1f km\n", km)
}`,

  jsonata: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/jsonata"
)

func main() {
	expr, err := jsonata.Compile("items.name")
	if err != nil {
		log.Fatal(err)
	}

	input := map[string]any{
		"items": []map[string]any{{"name": "a"}, {"name": "b"}},
	}
	names, err := expr.Evaluate(input)
	if err != nil {
		log.Fatal(err)
	}
	if !names.Defined {
		log.Fatal("No names found")
	}
	fmt.Println(names.Value)
}`,

  toml: String.raw`package main

import (
	"fmt"
	"log"

	"github.com/malcolmston/toml"
)

func main() {
	cfg, err := toml.Parse("title = \"Example\"")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(cfg["title"])
}`,
};
