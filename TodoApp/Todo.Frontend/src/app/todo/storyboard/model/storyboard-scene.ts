// Storyboard scene model — the lightweight JSON that gets persisted.
// A "scene" is NOT an image: it is a list of placed characters/objects plus
// camera state. A character's pose is just a map of joint -> euler angles.
// The PNG preview is rendered from this data and stored separately.

export type Vec3 = [number, number, number];

export type CharacterSource = 'mannequin' | 'vrm' | 'gltf';

/** A posed character placed in the scene. */
export interface CharacterPlacement {
  id: string;
  name: string;
  source: CharacterSource;
  /** VRM file url (asset/blob/api). Empty for the built-in mannequin. */
  url?: string;
  position: Vec3;
  /** euler rotation of the whole figure, in degrees. */
  rotation: Vec3;
  scale: number;
  /** jointName -> euler angles in degrees. Only non-zero joints are stored. */
  pose: Record<string, Vec3>;
}

/** A static prop placed in the scene (tree, house, mountain, ...). */
export interface ObjectPlacement {
  id: string;
  name: string;
  /** GLB/glTF url. */
  url: string;
  position: Vec3;
  rotation: Vec3;
  scale: number;
}

export interface CameraState {
  position: Vec3;
  target: Vec3;
}

export interface StoryboardScene {
  version: 1;
  characters: CharacterPlacement[];
  objects: ObjectPlacement[];
  camera: CameraState;
}

/** The persisted storyboard record (mirrors the backend DTO, Phase B). */
export interface Storyboard {
  id?: string;
  projectId?: string;
  name: string;
  scene: StoryboardScene;
  /** data: URL of the rendered preview frame. */
  previewDataUrl?: string;
}

export function emptyScene(): StoryboardScene {
  return {
    version: 1,
    characters: [],
    objects: [],
    camera: {
      position: [1.7, 1.25, 2.6],
      target: [0, 0.9, 0],
    },
  };
}
