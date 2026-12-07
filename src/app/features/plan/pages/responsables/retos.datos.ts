// «Contribuye a los retos del milenio»: preguntas propositivas de Girardota por dependencia. No son un
// diagnóstico. Los códigos (1–50 y T1–T5) se repiten en supabase/migrations/028_retos_milenio.sql.

export interface BloqueRetos {
  /** tema central del bloque */
  tema: string;
  retos: { codigo: string; pregunta: string }[];
}

const bloque = (tema: string, desde: number, preguntas: string[], prefijo = ''): BloqueRetos => ({
  tema,
  retos: preguntas.map((pregunta, i) => ({ codigo: prefijo + (desde + i), pregunta })),
});

export const RETOS: Record<string, BloqueRetos> = {
  agri: bloque('Campo, producción agropecuaria, economía campesina, ruralidad y conexión entre el campo y la ciudad.', 1, [
    '¿Cómo podríamos lograr que los productos de los campesinos de Girardota lleguen más fácilmente a los hogares del municipio?',
    '¿Qué ideas se nos ocurren para aprovechar mejor los terrenos productivos y evitar que se desperdicien alimentos?',
    '¿Cómo podríamos acercar a los jóvenes al campo y despertar su interés por las actividades agrícolas?',
    '¿Qué podríamos hacer para que los pequeños productores compartan herramientas, conocimientos y recursos?',
    '¿Cómo podríamos aprovechar los residuos orgánicos de los hogares, comercios y fincas para producir abonos y mejorar los cultivos?',
  ]),
  amb: bloque('Protección ambiental, biodiversidad, agua, residuos, sostenibilidad y educación ambiental.', 6, [
    '¿Cómo podríamos reducir la cantidad de basura que producimos diariamente en nuestros hogares y lugares de trabajo?',
    '¿Qué ideas podríamos implementar para recuperar, proteger y mantener limpios los espacios naturales del municipio?',
    '¿Cómo podríamos lograr que más personas separen correctamente sus residuos y aprovechen los materiales reciclables?',
    '¿Qué podríamos hacer para proteger las fuentes de agua y evitar su contaminación?',
    '¿Cómo podríamos convertir los barrios, instituciones educativas y espacios comunitarios en lugares más verdes y biodiversos?',
  ]),
  gob: bloque('Convivencia, seguridad, derechos humanos, prevención de violencias, participación y espacio público.', 11, [
    '¿Cómo podríamos mejorar la convivencia entre vecinos y resolver los conflictos cotidianos sin recurrir a la violencia?',
    '¿Qué ideas se nos ocurren para que niños, jóvenes y adultos puedan disfrutar de espacios públicos más seguros?',
    '¿Cómo podríamos prevenir situaciones de violencia y promover relaciones respetuosas dentro de los hogares?',
    '¿Qué podríamos hacer para que las personas conozcan mejor sus derechos y sepan cómo actuar cuando estos son vulnerados?',
    '¿Cómo podríamos fomentar la solidaridad entre vecinos y crear redes comunitarias de apoyo y prevención?',
  ]),
  hac: bloque('Emprendimiento, comercio, empleo, economía local, competitividad y cultura tributaria.', 16, [
    '¿Cómo podríamos ayudar a que los pequeños negocios del municipio sean más conocidos y encuentren nuevos clientes?',
    '¿Qué ideas podríamos desarrollar para conectar a las personas que buscan empleo con quienes necesitan trabajadores?',
    '¿Cómo podríamos aprovechar las habilidades y conocimientos de los habitantes para crear nuevos emprendimientos?',
    '¿Qué podríamos hacer para que los comercios y emprendimientos locales trabajen más unidos y se apoyen entre sí?',
    '¿Cómo podríamos hacer que más personas comprendan para qué sirven los impuestos y cómo contribuyen al desarrollo municipal?',
  ]),
  inf: bloque('Vías, infraestructura pública, accesibilidad, equipamientos y mantenimiento de espacios físicos.', 21, [
    '¿Cómo podríamos identificar y proponer mejoras para los andenes y caminos que dificultan el desplazamiento de las personas?',
    '¿Qué ideas se nos ocurren para recuperar espacios públicos deteriorados y convertirlos en lugares útiles para la comunidad?',
    '¿Cómo podríamos facilitar el desplazamiento de personas mayores y personas con discapacidad por el municipio?',
    '¿Qué podríamos hacer para identificar oportunamente daños en vías, puentes, parques y otras infraestructuras?',
    '¿Cómo podríamos aprovechar mejor los espacios públicos e instalaciones municipales que actualmente tienen poco uso?',
  ]),
  pla: bloque('Ordenamiento territorial, desarrollo urbano y rural, participación, planificación y apropiación del territorio.', 26, [
    '¿Cómo podríamos lograr que los habitantes conozcan mejor su municipio, sus veredas, barrios, recursos y oportunidades?',
    '¿Qué ideas podríamos proponer para que la ciudadanía participe más activamente en las decisiones que afectan su territorio?',
    '¿Cómo podríamos identificar y aprovechar los conocimientos, habilidades y talentos que existen en cada barrio y vereda?',
    '¿Qué podríamos hacer para que las necesidades y propuestas de las comunidades rurales y urbanas sean más visibles?',
    '¿Cómo podríamos imaginar y construir colectivamente el municipio que queremos tener dentro de diez o veinte años?',
  ]),
  sal: bloque('Promoción de la salud, prevención de enfermedades, bienestar, salud mental, cuidado y protección social.', 31, [
    '¿Cómo podríamos motivar a más personas a incorporar hábitos saludables en su vida cotidiana?',
    '¿Qué podríamos hacer para que las personas mayores tengan más oportunidades de compañía, participación y bienestar?',
    '¿Cómo podríamos promover conversaciones abiertas sobre salud mental y reducir los prejuicios que impiden buscar ayuda?',
    '¿Qué ideas podríamos desarrollar para mejorar las redes de apoyo y cuidado de personas que necesitan acompañamiento?',
    '¿Cómo podríamos acercar la información sobre prevención y cuidado de la salud a los hogares y comunidades?',
  ]),
  adm: bloque('Atención ciudadana, transformación digital, eficiencia institucional, información y servicios públicos administrativos.', 36, [
    '¿Cómo podríamos hacer que realizar trámites ante la Alcaldía sea más sencillo y comprensible para todos?',
    '¿Qué ideas podríamos implementar para que las personas encuentren fácilmente la información que necesitan sobre los servicios municipales?',
    '¿Cómo podríamos aprovechar la tecnología para acercar los servicios de la Alcaldía a las personas que tienen dificultades para desplazarse?',
    '¿Qué podríamos hacer para que los ciudadanos conozcan mejor cómo funciona la Alcaldía y qué hace cada dependencia?',
    '¿Cómo podríamos mejorar la comunicación entre la ciudadanía y los servidores públicos para resolver inquietudes y necesidades?',
  ]),
  tra: bloque('Movilidad, seguridad vial, transporte público, peatones, ciclistas y cultura ciudadana.', 41, [
    '¿Cómo podríamos hacer que caminar por el municipio sea una experiencia más segura y agradable?',
    '¿Qué ideas podríamos proponer para mejorar la movilidad en los sectores donde se presentan dificultades de circulación?',
    '¿Cómo podríamos fomentar el respeto entre conductores, motociclistas, ciclistas y peatones?',
    '¿Qué podríamos hacer para facilitar el desplazamiento de estudiantes y trabajadores hacia sus lugares de estudio y trabajo?',
    '¿Cómo podríamos promover alternativas de transporte más sostenibles y reducir los desplazamientos innecesarios en vehículos particulares?',
  ]),
  edu: bloque('Educación, cultura, patrimonio, lectura, formación, creatividad y oportunidades para niños y jóvenes.', 46, [
    '¿Cómo podríamos despertar en niños y jóvenes el interés por aprender cosas nuevas fuera del salón de clases?',
    '¿Qué podríamos hacer para recuperar, compartir y transmitir las historias, tradiciones y saberes de Girardota?',
    '¿Cómo podríamos crear más oportunidades para que las personas compartan sus talentos artísticos, culturales y creativos?',
    '¿Qué ideas podríamos desarrollar para que los libros, la lectura y el conocimiento estén más cerca de las comunidades?',
    '¿Cómo podríamos conectar a personas con diferentes habilidades para que enseñen y aprendan unas de otras?',
  ]),
  des: bloque('Preguntas transversales, que cruzan todas las secretarías.', 1, [
    '¿Cómo podríamos hacer que Girardota sea un municipio donde las personas se conozcan, se ayuden y trabajen más unidas?',
    '¿Qué podríamos hacer para que los jóvenes encuentren más oportunidades de desarrollar sus ideas y proyectos sin tener que abandonar el municipio?',
    '¿Cómo podríamos aprovechar mejor los conocimientos, las experiencias y los talentos de las personas mayores?',
    '¿Qué podríamos hacer para que las personas de las veredas y los barrios tengan más oportunidades de encontrarse, colaborar y compartir sus iniciativas?',
    '¿Cómo podríamos convertir las buenas ideas de los habitantes en proyectos que puedan ponerse en práctica y beneficiar a otras personas?',
  ], 'T'),
};
