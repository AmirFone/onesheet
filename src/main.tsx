import "@fontsource-variable/atkinson-hyperlegible-next/wght.css"
import "./styles.css"
import { render } from "solid-js/web"
import { App } from "./app"
import { backend } from "./backend"

const mount = document.getElementById("app")!
backend.load().then(
  (sheet) => render(() => <App sheet={sheet} />, mount),
  (error) => {
    mount.textContent = `Could not open your notes: ${error}`
  },
)
