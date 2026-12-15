/**
 * Dados estaticos da tripulacao. Ficam no codigo (nao no banco) porque sao
 * conteudo de jogo, iguais para todos os jogadores. Postos alinhados ao
 * GDD v4.1 (14/dez/2026); especie/traco seguem a arte de cada personagem.
 * A ficha de atributos vive em data/crew.ts.
 */
export type CrewRole =
  | 'comandante'
  | 'engenharia'
  | 'seguranca'
  | 'pilotagem'
  | 'medicina'
  | 'ciencias'

export type GameCharacter = {
  id: string
  name: string
  species: string
  /** Funcao de bordo — o que a pessoa faz na nave (GDD v4.1). */
  post: string
  role: CrewRole
  /** Papel em combate contra os construtos. */
  combat: string
  trait: string
  gear: string
  accent: string
}

export const CHARACTERS: GameCharacter[] = [
  {
    id: 'iakop',
    name: 'Iakop',
    species: 'Ganso-havaiano',
    post: 'Comandante',
    role: 'comandante',
    combat: 'Coordenação da equipe',
    trait: 'Racionalidade',
    gear: 'Console de comando',
    accent: '#9fb98a',
  },
  {
    id: 'dani',
    name: 'Dani',
    species: 'Lobo-guará',
    post: 'Engenheira-Chefe',
    role: 'engenharia',
    combat: 'Sistemas e reparos',
    trait: 'Lealdade',
    gear: 'Kit de ferramentas',
    accent: '#d97a4f',
  },
  {
    id: 'aadan',
    name: 'Aadan',
    species: 'Hiena',
    post: 'Oficial de Segurança',
    role: 'seguranca',
    combat: 'Defesa da equipe',
    trait: 'Imaturidade',
    gear: 'Anteparo de campo',
    accent: '#d0a32e',
  },
  {
    id: 'connor',
    name: 'Connor',
    species: 'Lebre-das-neves',
    post: 'Piloto/Navegador',
    role: 'pilotagem',
    combat: 'Manobras e rotas',
    trait: 'Fé',
    gear: 'Console de rota',
    accent: '#7fd4e8',
  },
  {
    id: 'kira',
    name: 'Kira',
    species: 'Raposa-orelhuda',
    post: 'Médica de Bordo',
    role: 'medicina',
    combat: 'Recuperação',
    trait: 'Criatividade',
    gear: 'Tiras de sutura ativa',
    accent: '#e07b9a',
  },
  {
    id: 'blanche',
    name: 'Blanché',
    species: 'Furão',
    post: 'Oficial Científica',
    role: 'ciencias',
    combat: 'Pesquisa e sinais',
    trait: 'Astúcia',
    gear: 'Estilete de sinal',
    accent: '#8d9db8',
  },
]
