import { createApp } from 'vue';
import {createRouter, createWebHistory} from "vue-router";
import store from "./stores/store.js";

import App from './App.vue';
import HomeView from './views/HomeView.vue';
import FullFrameView from './views/FullFrameView.vue';
import SpritesView from './views/SpritesView.vue';
import StringsView from './views/StringsView.vue';
import HighscoresView from './views/HighscoresView.vue';
import AdjustmentsView from './views/AdjustmentsView.vue';
import SoundsView from './views/SoundsView.vue';
import ChecksumView from './views/ChecksumView.vue';
import SettingsView from './views/SettingsView.vue';
import './registerServiceWorker'

const routes = [
    {
        path: '/wpcedit',
        component: HomeView
    },
    {
        path: '/wpcedit/fullframe',
        component: FullFrameView
    },
    {
        path: '/wpcedit/sprites',
        component: SpritesView
    },
    {
        path: '/wpcedit/strings',
        component: StringsView
    },
    {
        path: '/wpcedit/highscores',
        component: HighscoresView
    },
    {
        path: '/wpcedit/adjustments',
        component: AdjustmentsView
    },
    {
        path: '/wpcedit/sounds',
        component: SoundsView
    },
    {
        path: '/wpcedit/checksum',
        component: ChecksumView
    },
    {
        path: '/wpcedit/settings',
        component: SettingsView
    }
]

const router = createRouter({
    history: createWebHistory(),
    routes
})


router.afterEach((to) => {
    to.meta.transition = 'fade';
})

createApp(App).use(store).use(router).mount('#app');