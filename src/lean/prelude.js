// The Lean 4 prelude that every check runs against.
// Polynomials are dense integer coefficient lists (index = degree), so the
// kernel does the arithmetic itself: it recomputes products, derivatives and
// evaluations, then compares the result with what the student claimed.
export const PRELUDE = `-- Pizarra prelude: exact integer polynomials, kernel-checkable.
namespace Pz

def trim : List Int → List Int
  | [] => []
  | a :: t =>
    match trim t with
    | [] => if a = 0 then [] else [a]
    | t' => a :: t'

def padd : List Int → List Int → List Int
  | [], q => q
  | p, [] => p
  | a :: as, b :: bs => trim ((a + b) :: padd as bs)

def pneg : List Int → List Int
  | [] => []
  | a :: t => (-a) :: pneg t

def psub (p q : List Int) : List Int := padd p (pneg q)

def pmul : List Int → List Int → List Int
  | [], _ => []
  | _, [] => []
  | a :: as, b => padd (b.map (fun x => a * x)) (0 :: pmul as b)

def ppow : List Int → Nat → List Int
  | _, 0 => [1]
  | p, n + 1 => pmul p (ppow p n)

def pderivAux : List Int → Nat → List Int
  | [], _ => []
  | b :: bs, n => trim ((Int.ofNat n * b) :: pderivAux bs (n + 1))

def pderiv (p : List Int) : List Int := pderivAux (p.drop 1) 1

def peval (p : List Int) (x : Int) : Int :=
  p.foldr (fun c acc => c + x * acc) 0

end Pz
`;
