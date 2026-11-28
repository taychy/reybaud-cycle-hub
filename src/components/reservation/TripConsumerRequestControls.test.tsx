import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {it,expect,vi,beforeEach} from 'vitest';
import TripConsumerRequestControls from './TripConsumerRequestControls';
const rpc=vi.hoisted(()=>vi.fn());vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
beforeEach(()=>rpc.mockReset());
it('registra sin login y reutiliza la identidad de solicitud en un reintento sin tocar reservas',async()=>{
 rpc.mockResolvedValueOnce({data:null,error:{message:'Error de red aislado'}}).mockResolvedValueOnce({data:{ok:true,receipt_code:'22222222-2222-4222-8222-222222222222',received_at:'2026-11-28T23:00:00Z',status:'recibida'},error:null});
 render(<TripConsumerRequestControls eventId='408a8eb8-fb62-4a50-ad6d-040bd5716797'/>);
 fireEvent.click(screen.getByRole('button',{name:'Botón de arrepentimiento'}));fireEvent.change(screen.getByLabelText('Email de contacto'),{target:{value:'qa@example.invalid'}});
 fireEvent.click(screen.getByRole('button',{name:'Registrar solicitud'}));await waitFor(()=>expect(rpc).toHaveBeenCalledTimes(1));await waitFor(()=>expect(screen.getByRole('button',{name:'Registrar solicitud'})).not.toBeDisabled());
 fireEvent.click(screen.getByRole('button',{name:'Registrar solicitud'}));await waitFor(()=>expect(rpc).toHaveBeenCalledTimes(2));
 expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0]);expect(rpc.mock.calls[0][0]).toBe('submit_event_consumer_request');expect(rpc.mock.calls[0][1]).toMatchObject({p_access_token:null,p_kind:'arrepentimiento',p_reference:'',p_message:''});
});
