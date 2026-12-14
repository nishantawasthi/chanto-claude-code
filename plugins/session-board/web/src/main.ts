import { mount } from 'svelte'

import App from './App.svelte'
import { connectBoardFeed, startBoardClock } from './state/board.svelte.ts'
import './tokens.css'
import './board.css'

const boardRoot = document.getElementById('board')
if (!boardRoot) throw new Error('index.html has no #board element to mount the page in')

mount(App, { target: boardRoot })
connectBoardFeed()
startBoardClock()
