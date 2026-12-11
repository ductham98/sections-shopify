export function previewPhoto(name: string, alt: string, width?: number, height?: number) {
  return { src: `/preview-images/${name}.webp`, alt, width, height };
}

// Unsplash: https://images.unsplash.com/photo-1773847469674-189153e5e32d
export const SMART_HOME_PHOTO = previewPhoto("smart-home", "A bright dining room with houseplants");

export const DESK_MAT_PHOTOS = [
  // https://unsplash.com/photos/LLTTk7Pm5XY
  previewPhoto("desk-mat-black", "Black desk mat with a white mouse on a wooden desk", 1000, 1100),
  // https://unsplash.com/photos/_g0SLFllfBY
  previewPhoto("desk-mat-tan", "Tan leather mouse pad on a white desk", 1000, 1100),
];

interface PreviewBlockPhotos {
  type: string;
  photos: Array<{
    image: ReturnType<typeof previewPhoto>;
    mobile_image?: ReturnType<typeof previewPhoto>;
  }>;
}

export const PREVIEW_BLOCK_PHOTOS: Record<string, PreviewBlockPhotos> = {
  "hero-tabs-v1": {
    type: "slide",
    photos: [
      // https://unsplash.com/photos/-qXJwTm9ecw
      { image: previewPhoto("vitamins", "Golden supplement capsules on a dark surface") },
      // https://unsplash.com/photos/yIh0i6TYGrs
      { image: previewPhoto("yogurt", "Yogurt bowls with berries and granola") },
      // https://unsplash.com/photos/lhXycMCAlQk
      { image: previewPhoto("running", "A runner on a tree-lined path") },
    ],
  },
  "hero-tabs-v2": {
    type: "slide",
    photos: [
      // https://unsplash.com/photos/eLi-GNPh0MQ
      {
        image: previewPhoto("bedding", "Neutral bedding in a sunlit bedroom"),
        mobile_image: previewPhoto("bedding-mobile", "Neutral bedding in a sunlit bedroom"),
      },
      // https://unsplash.com/photos/yVp5kJCpojM
      {
        image: previewPhoto("living-room", "A warm living room with timber chairs and a sofa"),
        mobile_image: previewPhoto("living-room-mobile", "A warm living room with timber chairs and a sofa"),
      },
      // https://unsplash.com/photos/NA_lOSxbQHY
      {
        image: previewPhoto("linen", "Layers of cream and beige textiles"),
        mobile_image: previewPhoto("linen-mobile", "Layers of cream and beige textiles"),
      },
    ],
  },
  "room-gallery-v1": {
    type: "room",
    photos: [
      // https://unsplash.com/photos/pAU4Nac2J0U
      { image: previewPhoto("kitchen", "A kitchen with wood cabinets and a stone countertop") },
      // https://unsplash.com/photos/SQhulVG9nZg
      { image: previewPhoto("bedroom", "White linens in a quiet bedroom") },
      { image: previewPhoto("living-room-mobile", "A warm living room with timber chairs and a sofa") },
      // https://unsplash.com/photos/_XbcXekBecY
      { image: previewPhoto("studio", "A bright workspace with a desk and plants") },
      // https://unsplash.com/photos/frjvtsVykcU
      { image: previewPhoto("garden", "Outdoor seating surrounded by lush plants") },
    ],
  },
  "review-v1": {
    type: "review",
    photos: [
      { image: DESK_MAT_PHOTOS[1] },
      // https://unsplash.com/photos/AHAg7pUBaGA
      { image: previewPhoto("bedding-detail", "White bedding with a woven cover", 800, 640) },
      // https://unsplash.com/photos/dnOC07w13N4
      { image: previewPhoto("living-room-detail", "An upholstered chair and cushion in a sunny room", 800, 640) },
    ],
  },
};
