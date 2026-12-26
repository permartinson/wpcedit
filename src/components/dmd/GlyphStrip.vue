<template>
    <canvas ref="strip" class="strip" role="img" :aria-label="label" :width="picture.width * dotSize" :height="picture.height * dotSize"></canvas>
</template>

<script>
import { drawRow } from '../../helpers/textPicture.js';

// Characters of a font after each other, as dots
export default {
    name: 'GlyphStrip',
    props: {
        // Pictures (DmdImage) in one plane
        images: Array,
        // What it shows, for screen readers
        label: String
    },
    data() {
        return {
            dotSize: 4
        }
    },
    computed: {
        picture() {
            return drawRow(this.images.map((image) => ({ width: image.width, height: image.height, pixels: image.toPixels(0) })), 3);
        }
    },
    watch: {
        picture: { handler: 'draw', flush: 'post' }
    },
    mounted() {
        this.draw();
    },
    methods: {
        draw() {
            const { width, pixels } = this.picture;
            const context = this.$refs.strip.getContext('2d');
            context.clearRect(0, 0, this.$refs.strip.width, this.$refs.strip.height);
            context.fillStyle = 'rgb(220, 133, 33)';
            pixels.forEach((pixel, i) => {
                if (pixel) {
                    context.fillRect((i % width) * this.dotSize, Math.floor(i / width) * this.dotSize, this.dotSize - 1, this.dotSize - 1);
                }
            });
        }
    }
}
</script>

<style scoped>
.strip {
    display: block;
    max-width: 100%;
    background: #000;
    padding: var(--space-sm);
    border-radius: var(--radius-xs);
    box-sizing: border-box;
}
</style>
