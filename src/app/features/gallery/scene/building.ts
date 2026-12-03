import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
} from "three";
import { buildCeilings } from "./ceilings";
import { createFabric, Fabric } from "./fabric";
import { StoneFloor } from "./floor";
import { Gilt } from "./gilt";
import { buildHall } from "./hall";
import { BENCH, END_WALL_X, ENFILADE, HALF_DEPTH, PEDESTAL_RADIUS, ROTUNDA } from "./layout";
import { buildRooms } from "./rooms";
import { buildShading } from "./shading";
import { Stonework } from "./stonework";
import { brushedTexture, walnutTexture, writtenPageTexture } from "./textures";

/** Materials shared across the gallery scene. */
export interface Palette {
  /** Walls and everything built onto them, colored per vertex. */
  masonry: Material;
  /** Ceilings and the dome, colored per vertex and unlit. */
  plaster: Material;
  floor: StoneFloor;
  gold: Gilt;
  bone: Material;
  dark: Material;
  wood: Material;
  pedestal: Material;
  walnut: Material;
  /** Brushed brass for the larger metal surfaces. */
  brass: Material;
  paper: Material;
  /** Paper with handwriting on it. */
  page: Material;
}

export function createPalette(): Palette {
  // One texture as both color and bump map, so disposing `map` frees both
  const grain = walnutTexture();

  return {
    masonry: new MeshLambertMaterial({ vertexColors: true }),
    // Unlit: ceilings only get the hemisphere light's dark ground color and would render black
    plaster: new MeshBasicMaterial({ vertexColors: true }),
    floor: new StoneFloor(),
    gold: new Gilt(),
    bone: new MeshLambertMaterial({ color: 0xe8e5de }),
    dark: new MeshLambertMaterial({ color: 0x1c1a19 }),
    wood: new MeshLambertMaterial({ color: 0x5a4030 }),
    pedestal: new MeshStandardMaterial({ color: 0x33312e, roughness: 0.6, metalness: 0 }),
    walnut: new MeshStandardMaterial({
      map: grain,
      bumpMap: grain,
      bumpScale: 0.25,
      roughness: 0.6,
      metalness: 0,
    }),
    brass: new MeshStandardMaterial({
      color: 0xbd9a45,
      map: brushedTexture(),
      roughness: 0.5,
      metalness: 0.7,
    }),
    paper: new MeshStandardMaterial({ color: 0xd8d2c3, roughness: 0.92, metalness: 0 }),
    page: new MeshStandardMaterial({ map: writtenPageTexture(), roughness: 0.92, metalness: 0 }),
  };
}

/** A box mesh of the given size, centered at `x`, `y`, `z`. */
export function boxMesh(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: Material
): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  return mesh;
}

/** A stepped stone drum with a gilt band; round, so that the statue can stand turned on it. */
function buildPedestal(palette: Palette): Group {
  const group = new Group();
  const top = ROTUNDA.plinthHeight;
  const drum = (radius: number, height: number, y: number, material: Material) => {
    const mesh = new Mesh(new CylinderGeometry(radius, radius, height, 64), material);
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  group.add(
    drum(PEDESTAL_RADIUS + 0.2, 0.18, 0.09, palette.pedestal),
    drum(PEDESTAL_RADIUS, top - 0.26, 0.18 + (top - 0.26) / 2, palette.pedestal),
    drum(PEDESTAL_RADIUS + 0.1, 0.08, top - 0.04, palette.pedestal),
    drum(PEDESTAL_RADIUS + 0.006, 0.014, top - 0.2, palette.gold)
  );
  return group;
}

function buildHallFloor(palette: Palette): Group {
  const group = new Group();

  const floor = new Mesh(new CircleGeometry(ROTUNDA.radius, 72), palette.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  const inlay = new Mesh(new RingGeometry(3.3, 3.34, 96), palette.gold);
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = 0.004;

  group.position.x = ROTUNDA.x;
  group.add(floor, inlay, buildPedestal(palette));
  return group;
}

function buildRoomsFloor(palette: Palette): Mesh {
  // Starts inside the first doorway, slightly above the hall floor, to avoid z-fighting there
  const floorFrom = ENFILADE.from - 0.15;
  const floor = new Mesh(
    new PlaneGeometry(END_WALL_X - floorFrom, HALF_DEPTH * 2 + 0.4),
    palette.floor
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((floorFrom + END_WALL_X) / 2, 0.001, 0);
  floor.receiveShadow = true;
  return floor;
}

function buildBench(palette: Palette): Mesh[] {
  return [
    boxMesh(2.4, 0.08, 0.6, BENCH.x, 0.45, BENCH.z, palette.wood),
    boxMesh(0.08, 0.42, 0.5, BENCH.x - 1, 0.21, BENCH.z, palette.wood),
    boxMesh(0.08, 0.42, 0.5, BENCH.x + 1, 0.21, BENCH.z, palette.wood),
  ];
}

export function buildArchitecture(palette: Palette): Group {
  const building = new Group();
  const floor = buildRoomsFloor(palette);

  // Static geometry is merged into five meshes. The hall is kept apart from the rooms, so frustum
  // culling skips it from most rooms.
  const rooms = createFabric();
  const hall: Fabric = { masonry: new Stonework(), plaster: new Stonework(), gilt: rooms.gilt };
  buildHall(hall);
  buildRooms(rooms);
  buildCeilings(rooms.plaster);
  const merged: [name: string, stone: Stonework, material: Material][] = [
    ["hall-masonry", hall.masonry, palette.masonry],
    ["hall-plaster", hall.plaster, palette.plaster],
    ["rooms-masonry", rooms.masonry, palette.masonry],
    ["rooms-plaster", rooms.plaster, palette.plaster],
    ["gilt", rooms.gilt, palette.gold],
  ];
  const staticMeshes = merged.map(([name, stone, material]) => {
    const mesh = new Mesh(stone.geometry(), material);
    mesh.name = name;
    return mesh;
  });

  building.add(floor, buildHallFloor(palette), ...staticMeshes, buildShading());
  building.add(...buildBench(palette));
  return building;
}
