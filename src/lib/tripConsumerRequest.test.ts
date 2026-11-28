import {describe,it,expect} from 'vitest';
import {consumerRequestInputSchema,consumerReceiptSchema,newConsumerSubmission} from './tripConsumerRequest';
const input={eventId:'408a8eb8-fb62-4a50-ad6d-040bd5716797',kind:'baja',email:' Persona@Example.invalid ',reference:'',message:''};
describe('Derechos del participante sin cuenta',()=>{
 it('normaliza contacto pero no requiere login ni motivo',()=>{expect(consumerRequestInputSchema.parse(input)).toMatchObject({email:'persona@example.invalid',reference:'',message:''});});
 it('admite arrepentimiento sin datos financieros',()=>{expect(consumerRequestInputSchema.parse({...input,kind:'arrepentimiento'}).kind).toBe('arrepentimiento');});
 it('rechaza acciones que pretendan devolver dinero',()=>{expect(()=>consumerRequestInputSchema.parse({...input,kind:'refund'})).toThrow();});
 it('no acepta confirmación ficticia de recepción',()=>{expect(()=>consumerReceiptSchema.parse({ok:true,status:'recibida'})).toThrow();});
 it('genera identidad idempotente y secreto de constancia de 256 bits',()=>{const a=newConsumerSubmission(),b=newConsumerSubmission();expect(a.secret).toMatch(/^[a-f0-9]{64}$/);expect(a.id).not.toBe(b.id);expect(a.secret).not.toBe(b.secret);});
});
