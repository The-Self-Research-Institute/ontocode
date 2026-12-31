export const isInferredEntity = (item: { metadata?: Record<string, any>; [key: string]: any }): boolean =>
  item?.metadata?.inferred === true || item?.metadata?.assertion === 'inferred' || item?.inferred === true || item?.isInferred === true;
