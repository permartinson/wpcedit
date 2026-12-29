<template>
    <BaseModal :show="show" labelledBy="fullframe-window-title" @close="$emit('close')" @step="step">
        <ModalHeader
            :stepBtns="true"
            :closeBtn="true"
            :title="title"
            titleId="fullframe-window-title"
            @next="goNext()"
            @prev="goPrev()"
            @next2="goN2()"
            @prev2="goP2()"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body">
            <MainDmd :image0="image0()" :image1="image1()" :index="planeIndices.current" ref="main" :label="mainDescription()"></MainDmd>
            <p class="label-sm image-info">{{ infoText() }}</p>
            <div class="sub-dmds blend">
                <SubDmd
                    class="plane plane0"
                    :title="this.currPlaneTitle"
                    :isEnabled="true"
                    :image="mainImage()"
                    :label="imageName(planeIndices.current)">
                </SubDmd>
                <SubDmd
                    class="plane plane1"
                    :checkbox="this.blendPlaneLabel"
                    :image="blendImage()"
                    :label="imageName(planeIndices.blend)"
                    :isEnabled="this.doBlend"
                    :navBtns="true"
                    @next="goToNextBlendPlane()"
                    @prev="goToPrevBlendPlane()"
                    @enabled="setBlendStatus">
                </SubDmd>
            </div>
            <div class="sub-dmds merge">
                <div class="plane plane0">
                    <SubDmd
                        :checkbox="this.merge0Label"
                        :image="merge0Image()"
                        :label="imageName(planeIndices.merge0)"
                        :isEnabled="this.doMerge0"
                        :navBtns="true"
                        @next="goToNextMerge0Plane()"
                        @prev="goToPrevMerge0Plane()"
                        @enabled="setMerge0Status">
                    </SubDmd>
                    <CheckBox v-if="settings.optionalInbetweening" class="in-between" @change="setBetween0Status" :checked="true" label="Also apply the planes in between" ref="inBetween0"></CheckBox>
                </div>
                <div>
                    <SubDmd
                        class="plane plane1"
                        :checkbox="this.merge1Label"
                        :image="merge1Image()"
                        :label="imageName(planeIndices.merge1)"
                        :isEnabled="this.doMerge1"
                        :navBtns="true"
                        @next="goToNextMerge1Plane()"
                        @prev="goToPrevMerge1Plane()"
                        @enabled="setMerge1Status">
                    </SubDmd>
                    <CheckBox v-if="settings.optionalInbetweening" class="in-between" @change="setBetween1Status" :checked="true" label="Also apply the planes in between" ref="inBetween1"></CheckBox>
                </div>
            </div>
        </div>
        <ModalFooter>
            <ExportSection @export-main="exportCurrentFrame(0)" @export-blend="exportCurrentFrame(1)" @export-blended="exportBlended()" :options="options" :single="singleButton">
                <div v-if="exportOption == asepriteOption" class="range" role="group" aria-labelledby="fullframe-range-label">
                    <p class="label-sm" id="fullframe-range-label">Images:</p>
                    <!-- The range always starts at the image shown, so only
                         the last image is chosen -->
                    <span class="range-from label-sm">{{ rangeFrom() }}</span>
                    <span class="range-to label-sm">to</span>
                    <NumeralInput label="Last image of the range" :value="rangeTo()" :min="0" :max="maxFullFrameIndex - 1" :maxlength="5" @input="setRangeTo"></NumeralInput>
                    <StandardButton @click="exportRange()" size="small" class="btn">Export range</StandardButton>
                </div>
                <p v-if="exportError" class="export-error" role="alert">{{ exportError }}</p>
            </ExportSection>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import ExportSection from '../ExportSection.vue';
import NumeralInput from '../inputs/NumeralInput.vue';
import StandardButton from '../buttons/StandardButton.vue';
import MainDmd from '../../dmd/MainDmd.vue';
import SubDmd from '../../dmd/SubDmd.vue';
import CheckBox from '../../ui/CheckBox.vue';
import { toHex } from '../../../helpers/formatting.js';
import { stepIndex } from '../../../helpers/stepping.js';
import { imageInfoText } from '../../../helpers/imageInfo.js';
import { storeToRefs } from 'pinia';
import store from "../../../stores/store.js";
import { useMainStore } from '../../../stores/mainStore.js';

const MainStore = useMainStore(store);
// The place of 'Aseprite file' in the list of export formats
const ASEPRITE_OPTION = 4;
const PNG_OPTION = 0;

export default {
    name: 'SpriteModal',
    components: { 
        BaseModal,
        ModalHeader,
        ModalFooter,
        ExportSection,
        NumeralInput,
        StandardButton,
        MainDmd,
        SubDmd,
        CheckBox
    },
    setup() {
        const { exportOption, settings, maxFullFrameIndex } = storeToRefs(MainStore);
        return {
            exportOption,
            settings,
            maxFullFrameIndex
        }
    },
    data() {
        // fetch the selected export option and create an object to pass the data for the selector
        const options = new Array();
        const labels = [
            'PNG image from render',
            'Monochrome BMP image',
            'Monochrome BMP image (inverted)',
            'Raw byte array',
            'Aseprite file'
        ]
        for(let i=0;i<labels.length;i++) {
            const selected = (i == this.exportOption);
            options.push({value:i,label:labels[i],selected:selected})
        }

        return {
            doBlend: true,
            doMerge0: false,
            doMerge1: false,
            offset: 0,
            blendOffset: 1,
            merge0Offset: 2,
            merge1Offset: 3,
            doInBetween0: true,
            doInBetween1: true,
            exportMainDmd: -1,
            options: options,
            asepriteOption: ASEPRITE_OPTION,
            // The last image for "Export range", which starts at the image shown
            rangeEnd: null,
            exportError: ''

        }
    },
    props: {
        show: Boolean,
        index: Number
    },
    computed: {
        // One export button instead of one per plane: PNG always saves
        // the render (what the display shows), and Aseprite saves the
        // blended planes while "Blend with" is checked
        singleButton() {
            if(this.exportOption == PNG_OPTION) {
                return 'Export render';
            }
            return this.doBlend && this.exportOption == ASEPRITE_OPTION ? 'Export blended planes' : '';
        },
        planeIndices() {
            const currIndex = Math.max(this.index+this.offset,0);
            return {
                current: currIndex,
                blend: Math.max(currIndex+this.blendOffset,0),
                merge0: Math.max(currIndex+this.merge0Offset,0),
                merge1: Math.max(currIndex+this.merge1Offset,0)
            }
        },
        // create strings for labels and titles:
        currPlaneTitle() {
            return `This plane, index ${this.planeIndices.current}`;
        },
        blendPlaneLabel() {
            return `Blend with index ${this.planeIndices.blend}`;
        },
        merge0Label() {
            return `Apply index ${this.planeIndices.merge0} on top`;
        },
        merge1Label() {
            return `Apply index ${this.planeIndices.merge1} on top`;
        },
        title() {
            return `Image ${toHex(MainStore.getFullFrameImageAt(this.planeIndices.current).address,6)}`;
        },
        subTitle() {
            return `Table ${toHex(MainStore.getGraphicsTableAddress(),6)}`;
        }
    },
    methods: {
        // Where the image is and how many bytes it takes, and before the
        // changes if it has been changed (phase F.4)
        infoText() {
            return imageInfoText(MainStore.imageInfo(this.planeIndices.current));
        },
        // Descriptions of the images for screen readers
        imageName(index) {
            return `Image ${index}, encoding ${toHex(MainStore.getFullFrameImageAt(index).encoding)}`;
        },
        mainDescription() {
            const indices = this.planeIndices;
            let description = this.imageName(indices.current);
            if(this.doBlend) {
                description += `, blended with image ${indices.blend}`;
            }
            if(this.doMerge0) {
                description += `, image ${indices.merge0} applied on top`;
            }
            if(this.doMerge1) {
                description += `, image ${indices.merge1} applied on top`;
            }
            return description;
        },
        // The arrow keys (see BaseModal): -1 or 1, or -2 or 2 with Shift
        step(steps) {
            ({ '-2': this.goP2, '-1': this.goPrev, '1': this.goNext, '2': this.goN2 })[steps]();
        },
        image0() {
            return this.mainImage();
        },
        image1() {
            if(this.doBlend) {
                return this.blendImage();
            }
            return this.mainImage();
        },
        mainImage() {
            const indices = this.planeIndices;
            if(this.doMerge0) { // apply the merge image if checked
                let image1 = MainStore.getFullFrameImageAt(indices.current);
                if(this.doInBetween0) { // if in-betweening is active (default), figure out the frames between the main frame and the merge frame
                    for(let i=1; i<=Math.abs(indices.merge0-indices.current); i++) {
                        if(this.doBlend && i%2!=0) { // if blend is active, only use every second frame (because the other most likely belongs to the blend frame)
                            continue;
                        } else {
                            const image2 = MainStore.getFullFrameImageAt(indices.current+i);
                            image1 = MainStore.mergePlanes(image1,image2);
                        }
                    }
                } else {
                    const image2 = MainStore.getFullFrameImageAt(indices.merge0);
                    image1 = MainStore.mergePlanes(image1,image2);
                }
                return image1.planes[0];
            }
            return MainStore.getFullFrameImageAt(indices.current).planes[0];
        },
        blendImage() {
            const indices = this.planeIndices;
            let image1 = MainStore.getFullFrameImageAt(indices.blend);
            if(this.doMerge1) { // apply the merge image if checked
                if(this.doInBetween1) { // if in-betweening is active (default), figure out the frames between the main frame and the merge frame
                    for(let i=1; i<=Math.abs(indices.merge1-indices.current); i++) {
                        if(this.doBlend && i%2!=1) { // if blend is active, only use every second frame (because the other most likely belongs to the main frame)
                            continue;
                        } else {
                            const image2 = MainStore.getFullFrameImageAt(indices.current+i);
                            image1 = MainStore.mergePlanes(image1,image2)
                        }
                    }
                } else {
                    const image2 = MainStore.getFullFrameImageAt(indices.merge1);
                    image1 = MainStore.mergePlanes(image1,image2)
                }
                return image1.planes[0];
            }
            return MainStore.getFullFrameImageAt(indices.blend).planes[0];
        },
        merge0Image() {
            const indices = this.planeIndices;
            return MainStore.getFullFrameImageAt(indices.merge0).planes[0];
        },
        merge1Image() {
            const indices = this.planeIndices;
            return MainStore.getFullFrameImageAt(indices.merge1).planes[0];
        },
        setBlendStatus(state) {
            if(state == true) {
                this.doBlend = true;
            } else if(state == false) {
                this.doBlend = false;
            }
        },
        setMerge0Status(state) {
            if(state == true) {
                this.doMerge0 = true;
            } else if(state == false) {
                this.doMerge0 = false;
            }
        },
        setMerge1Status(state) {
            if(state == true) {
                this.doMerge1 = true;
            } else if(state == false) {
                this.doMerge1 = false;
            }
        },
        setBetween0Status(state) {
            if(state == true) {
                this.doInBetween0 = true;
            } else if(state == false) {
                this.doInBetween0 = false;
            }
        },
        setBetween1Status(state) {
            if(state == true) {
                this.doInBetween1 = true;
            } else if(state == false) {
                this.doInBetween1 = false;
            }
        },
        goToNextBlendPlane() {
            if(this.planeIndices.blend < this.maxFullFrameIndex - 1) {
                this.blendOffset++;
            }
        },
        goToPrevBlendPlane() {
            if(this.planeIndices.blend > 0) {
                this.blendOffset--;
            }
        },
        // The last of the images on top that move when this one does: both of
        // them if in blend mode
        lastOnTop(index) {
            return this.doBlend ? Math.max(this.planeIndices.merge0, this.planeIndices.merge1) : index;
        },
        goToNextMerge0Plane() {
            let offset = 1;
            if(this.doInBetween0 && this.doBlend) { // in-betweening will only render evey other frame, so we need to skip one
                offset = 2;
            }
            if(this.lastOnTop(this.planeIndices.merge0) + offset >= this.maxFullFrameIndex) {
                return;
            }
            this.merge0Offset += offset;
            if(this.doBlend) { // syncronize if in blend mode
                this.merge1Offset += offset;
            }
        },
        goToPrevMerge0Plane() {
            let offset = 1;
            if(this.doInBetween0 && this.doBlend) { // in-betweening will only render evey other frame, so we need to skip one
                offset = 2;
            }
            if(this.merge0Offset > 0) {
               this.merge0Offset-=offset;
               if(this.doBlend) { // syncronize if in blend mode
                    this.merge1Offset -= offset;
                }
            }
        },
        goToNextMerge1Plane() {
            let offset = 1;
            if(this.doInBetween1 && this.doBlend) { // in-betweening will only render evey other frame, so we need to skip one
                offset = 2;
            }
            if(this.lastOnTop(this.planeIndices.merge1) + offset >= this.maxFullFrameIndex) {
                return;
            }
            this.merge1Offset+=offset;
            if(this.doBlend) { // syncronize if in blend mode
                this.merge0Offset += offset;
            }
        },
        goToPrevMerge1Plane() {
            let offset = 1;
            if(this.doInBetween1 && this.doBlend) { // in-betweening will only render evey other frame, so we need to skip one
                offset = 2;
            }
            if(this.merge1Offset > this.blendOffset) {
                this.merge1Offset -= offset;
                if(this.doBlend) { // syncronize if in blend mode
                    this.merge0Offset -= offset;
                }
            }
        },
        goTo(index) {
            this.offset = index - this.index;
            this.setInitValues();
        },
        goNext() {
            this.goTo(this.imageAfter(this.planeIndices.current, 1));
        },
        goPrev() {
            this.goTo(this.imageAfter(this.planeIndices.current, -1));
        },
        goN2() {
            this.goTo(this.imageAfter(this.planeIndices.current, 2));
        },
        goP2() {
            this.goTo(this.imageAfter(this.planeIndices.current, -2));
        },
        // The image so many steps away, or the first or the last
        imageAfter(index, steps) {
            return stepIndex(index, steps, this.maxFullFrameIndex);
        },
        setInitValues() {
            // reset the values
            this.doMerge0 = false;
            this.doMerge1 = false;
            this.blendOffset = 1;
            this.merge0Offset = 2;
            this.merge1Offset = 3;
            // A chosen end before the image shown is from another range
            if(this.rangeEnd < this.planeIndices.current) {
                this.rangeEnd = null;
            }
        },
        rangeFrom() {
            return this.planeIndices.current;
        },
        rangeTo() {
            return this.rangeEnd ?? Math.min(this.planeIndices.current + 15, this.maxFullFrameIndex - 1);
        },
        // NumeralInput sends its value, and the field's own input event
        // reaches this handler too
        rangeValue(value) {
            return value instanceof Event ? null : Number(value);
        },
        setRangeTo(value) {
            this.rangeEnd = this.rangeValue(value) ?? this.rangeEnd;
        },
        // The images the window shows on top of the main image, if any
        mergedIndices(merge, between, target) {
            const indices = this.planeIndices;
            if(!between) {
                return [target];
            }
            const list = [];
            for(let i=1; i<=Math.abs(target-indices.current); i++) {
                if(this.doBlend && i%2 != merge) {
                    continue;
                }
                list.push(indices.current+i);
            }
            return list;
        },
        // 'blended' (the main and the blend image in four shades, as
        // shown), 0 (the main image) or 1 (the blend image), in two colors.
        // Images placed on top are exported as shown.
        async exportAseprite(which) {
            const indices = this.planeIndices;
            this.exportError = '';
            try {
                const merged0 = this.doMerge0 ? { plane: this.mainImage(), indices: this.mergedIndices(0, this.doInBetween0, indices.merge0) } : null;
                const merged1 = this.doMerge1 ? { plane: this.blendImage(), indices: this.mergedIndices(1, this.doInBetween1, indices.merge1) } : null;
                if(which == 'blended') {
                    const sprite = await MainStore.asepriteImageWindow({ index: indices.current, blendIndex: indices.blend, merged0, merged1 });
                    await MainStore.saveAseprite(sprite, `image-${indices.current}-${indices.blend}`);
                } else if(which == 1) {
                    await MainStore.saveAseprite(await MainStore.asepriteImageWindow({ index: indices.blend, merged0: merged1 }), `image-${indices.blend}`);
                } else {
                    await MainStore.saveAseprite(await MainStore.asepriteImageWindow({ index: indices.current, merged0 }), `image-${indices.current}`);
                }
            } catch(error) {
                this.exportError = error.message;
            }
        },
        exportBlended() {
            if(this.exportOption == ASEPRITE_OPTION) {
                this.exportAseprite('blended');
            } else {
                this.$refs.main.downloadPng();
            }
        },
        async exportRange() {
            this.exportError = '';
            const from = Math.max(0, Math.min(this.rangeFrom(), this.rangeTo()));
            const to = Math.min(this.maxFullFrameIndex - 1, Math.max(this.rangeFrom(), this.rangeTo()));
            if(!(to >= from)) {
                this.exportError = 'Choose a first and a last image.';
                return;
            }
            const indices = Array.from({ length: to - from + 1 }, (_, i) => from + i);
            try {
                // With "Blend with", two images after each other make one frame
                const sprite = await MainStore.asepriteFullFrames(indices, { blend: this.doBlend });
                await MainStore.saveAseprite(sprite, `images-${from}-${to}${this.doBlend ? '-blended' : ''}`);
            } catch(error) {
                this.exportError = error.message;
            }
        },
        exportCurrentFrame(planeToExport) {
            if(this.exportOption == ASEPRITE_OPTION) {
                this.exportAseprite(planeToExport);
                return;
            }
            let image = this.mainImage();
            let index = this.planeIndices.current;
            if(planeToExport == 1) {
                image = this.blendImage();
                index = this.planeIndices.blend;
            }
            if(this.exportOption == 3) { // raw daya array export
                let dataString =  MainStore.exportAsDataArray(image);
                let link = document.createElement("a");
                link.href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(dataString);
                const filename = "plane"+index+".txt";
                link.download = filename;
                link.style.display = "none";
                document.body.appendChild(link);
                link.click();
                link.parentNode.removeChild(link);
            } else if(this.exportOption == 1 || this.exportOption == 2) { // bitmap export
                let inverted = false;
                if(this.exportOption == 2) {
                    inverted = true;
                }
                const bmp = MainStore.exportAs1bitBmp(image,inverted,128,32);
                let link = document.createElement("a");
                link.href = 'data:image/bmp;base64,' + bmp;
                const filename = "plane"+index+".bmp";
                link.download = filename;
                link.style.display = "none";
                document.body.appendChild(link);
                link.click();
                link.parentNode.removeChild(link);
            }
        }
    },
    updated() {
        // The window has been opened or closed, so nothing is left from the
        // image before
        this.offset = 0;
        this.rangeEnd = null;
        this.exportError = '';
        this.setInitValues();
    }
}
</script>

<style scoped>
.range {
    display: flex;
    flex-flow: row;
    align-items: center;
    gap: var(--space-sm);
}
.range-to {
    margin: 0 var(--space-xs);
}
.export-error {
    margin-left: var(--space-md);
}
.sub-dmds {
    margin-top: var(--space-md);
    display: grid;
    gap: var(--space-md);
    grid-template-columns: 1fr 1fr;
}
.plane {
    justify-self: left;
}
.modal-body {
    margin: 0 var(--space-md);
}
.in-between {
    margin-top: var(--space-sm);
    margin-bottom: var(--space-md);
}
.image-info {
    margin-top: var(--space-xs);
    color: var(--grey9);
}
</style>