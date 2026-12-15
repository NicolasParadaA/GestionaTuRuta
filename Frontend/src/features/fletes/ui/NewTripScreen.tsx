import { TripForm } from './TripForm'

/** Pantalla «Nuevo flete»: el formulario sin flete de partida, que se guarda como uno nuevo. */
export function NewTripScreen() {
  return <TripForm trip={null} expenses={[]} />
}
